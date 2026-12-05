import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { z } from "zod";
import {
  createGameSchema,
  numberOptions,
  rulesSchema,
  rulesForSize,
  spotifyIdSchema,
  type Game,
} from "../shared/game.ts";
import { LocalStore } from "./local-store.ts";
import { spotifyPlaylist } from "./spotify.ts";
import { quizApi, type StoredQuiz } from "./quiz-api.ts";
import { publishQuiz } from "./quiz-realtime.ts";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ses = new SESv2Client({});
const ssm = new SSMClient({});
const local = process.env.BINGO_LOCAL === "1";
const localStore = local
  ? LocalStore.open(process.env.BINGO_LOCAL_DATA ?? ".local-data/games.json")
  : undefined;
const table = process.env.TABLE_NAME ?? (local ? "local" : undefined);
if (!table) throw new Error("TABLE_NAME is required.");
async function send(command: GetCommand): Promise<import("@aws-sdk/lib-dynamodb").GetCommandOutput>;
async function send(command: PutCommand): Promise<import("@aws-sdk/lib-dynamodb").PutCommandOutput>;
async function send(
  command: QueryCommand,
): Promise<import("@aws-sdk/lib-dynamodb").QueryCommandOutput>;
async function send(
  command: UpdateCommand,
): Promise<import("@aws-sdk/lib-dynamodb").UpdateCommandOutput>;
async function send(command: GetCommand | PutCommand | QueryCommand | UpdateCommand) {
  const store = await localStore;
  if (command instanceof GetCommand) return store ? store.get(command) : db.send(command);
  if (command instanceof PutCommand) return store ? store.put(command) : db.send(command);
  if (command instanceof QueryCommand) return store ? store.query(command) : db.send(command);
  return store ? store.update(command) : db.send(command);
}
const gameId = z.string().uuid();
const cardNumber = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const expires = () => Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
const json = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

type StoredGame = { pk: string; sk: string; tokenHash: string; expiresAt: number; game: Game };
async function getGame(id: string): Promise<StoredGame | undefined> {
  const result = await send(
    new GetCommand({
      TableName: table,
      Key: { pk: `GAME#${id}`, sk: "META" },
      ConsistentRead: true,
    }),
  );
  const item = result.Item as StoredGame | undefined;
  return item && item.expiresAt > Date.now() / 1000 ? item : undefined;
}

function authorized(item: StoredGame, event: APIGatewayProxyEventV2): boolean {
  const token = event.headers["x-organizer-token"];
  if (!token || token.length > 200) return false;
  return timingSafeEqual(Buffer.from(item.tokenHash, "hex"), Buffer.from(digest(token), "hex"));
}

async function youtubePlaylist(id: string) {
  const parameter = process.env.YOUTUBE_KEY_PARAMETER;
  const result =
    !local && parameter
      ? await getParameter(parameter, "YouTube API key is not configured.")
      : undefined;
  const key = local ? process.env.YOUTUBE_API_KEY : result;
  if (!key) throw new Error("YouTube API key is not configured.");
  const entries: { title: string; videoId: string }[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    if (++pages > 3) throw new Error("Playlists must contain at most 150 videos.");
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.search = new URLSearchParams({
      part: "snippet,contentDetails",
      playlistId: id,
      maxResults: "50",
      key,
      ...(pageToken ? { pageToken } : {}),
    }).toString();
    const response = await fetch(url);
    if (!response.ok)
      throw new Error(
        `YouTube playlist import failed (${response.status}). Check that the playlist is public.`,
      );
    const parsed = z
      .object({
        nextPageToken: z.string().optional(),
        items: z.array(
          z.object({
            snippet: z.object({ title: z.string() }),
            contentDetails: z.object({ videoId: z.string() }),
          }),
        ),
      })
      .parse(await response.json());
    for (const entry of parsed.items) {
      if (entry.snippet.title !== "Private video" && entry.snippet.title !== "Deleted video") {
        entries.push({ title: entry.snippet.title, videoId: entry.contentDetails.videoId });
      }
    }
    pageToken = parsed.nextPageToken;
    if (entries.length > 150)
      throw new Error("Playlists must contain at most 150 available videos.");
  } while (pageToken);
  return entries;
}
async function getParameter(name: string, missingMessage: string) {
  try {
    const result = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
    return result.Parameter?.Value;
  } catch (error) {
    if (error instanceof Error && error.name === "ParameterNotFound") {
      throw new Error(missingMessage);
    }
    throw error;
  }
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  const path = event.rawPath.replace(/^\/api/, "");
  try {
    const body: unknown = event.body ? JSON.parse(event.body) : {};
    if (path === "/quiz-config" && method === "GET") {
      return json(200, { websocketUrl: process.env.WEBSOCKET_URL ?? null });
    }
    if (path === "/quizzes" || path.startsWith("/quizzes/")) {
      return await quizApi(event, body, {
        get: async (pk) => {
          const result = await send(
            new GetCommand({
              TableName: table,
              Key: { pk, sk: "META" },
              ConsistentRead: true,
            }),
          );
          return result.Item as StoredQuiz | undefined;
        },
        put: async (item) => {
          await send(
            new PutCommand({
              TableName: table,
              Item: item,
              ConditionExpression: "attribute_not_exists(pk)",
            }),
          );
        },
        update: async (pk, version, game, expiresAt) => {
          await send(
            new UpdateCommand({
              TableName: table,
              Key: { pk, sk: "META" },
              UpdateExpression: "SET game = :game, expiresAt = :expires",
              ConditionExpression: "game.version = :version",
              ExpressionAttributeValues: {
                ":game": game,
                ":expires": expiresAt,
                ":version": version,
              },
            }),
          );
        },
        notify: async (id) => {
          try {
            await publishQuiz(id);
          } catch (error) {
            console.error("Quiz notification failed", error);
          }
        },
      });
    }
    if (method === "POST" && path === "/games") {
      const input = createGameSchema.parse(body);
      const id = randomUUID();
      const token = randomBytes(32).toString("base64url");
      const game: Game = {
        ...input,
        id,
        options: input.type === "numbers" ? numberOptions(input.size) : input.options,
        draws: [],
        version: 0,
        round: 0,
        createdAt: new Date().toISOString(),
      };
      await send(
        new PutCommand({
          TableName: table,
          Item: {
            pk: `GAME#${id}`,
            sk: "META",
            tokenHash: digest(token),
            expiresAt: expires(),
            game,
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
      return json(201, { game, token });
    }
    if (method === "POST" && path === "/youtube") {
      const input = z
        .object({
          playlistId: z
            .string()
            .regex(/^[A-Za-z0-9_-]+$/)
            .max(100),
        })
        .parse(body);
      return json(200, { entries: await youtubePlaylist(input.playlistId) });
    }
    if (method === "POST" && path === "/spotify") {
      const input = z.object({ playlistId: spotifyIdSchema }).parse(body);
      const missing = "Spotify credentials are not configured.";
      const [clientId, clientSecret] = local
        ? [process.env.SPOTIFY_CLIENT_ID, process.env.SPOTIFY_CLIENT_SECRET]
        : await Promise.all(
            [
              process.env.SPOTIFY_CLIENT_ID_PARAMETER,
              process.env.SPOTIFY_CLIENT_SECRET_PARAMETER,
            ].map((name) => (name ? getParameter(name, missing) : undefined)),
          );
      if (!clientId || !clientSecret) throw new Error(missing);
      return json(200, {
        entries: await spotifyPlaylist(input.playlistId, { clientId, clientSecret }),
      });
    }
    if (method === "POST" && path === "/feedback") {
      const input = z
        .object({
          message: z.string().trim().min(1).max(5000),
          name: z.string().trim().max(100).optional(),
          email: z.union([z.email(), z.literal("")]).optional(),
          website: z.string().max(0).optional(),
        })
        .parse(body);
      if (local) throw new Error("Feedback email is not available in local mode.");
      const address = process.env.FEEDBACK_EMAIL;
      if (!address) throw new Error("Feedback is not configured.");
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: `BingoFlamingo <${address}>`,
          Destination: { ToAddresses: [address] },
          ReplyToAddresses: input.email ? [input.email] : undefined,
          Content: {
            Simple: {
              Subject: {
                Data: `BingoFlamingo feedback${input.name ? ` from ${input.name.replace(/[\r\n]/g, " ")}` : ""}`,
              },
              Body: {
                Text: {
                  Data: `Name: ${input.name || "(not given)"}\nEmail: ${input.email || "(not given)"}\n\n${input.message}`,
                },
              },
            },
          },
        }),
      );
      return json(200, { ok: true });
    }
    const match = path.match(
      /^\/games\/([0-9a-f-]+)(?:\/(heartbeat|presence|draws|rules|reset))?$/,
    );
    if (!match || !gameId.safeParse(match[1]).success) return json(404, { error: "Not found." });
    const item = await getGame(match[1]);
    if (!item) return json(404, { error: "Game not found or expired." });
    const { game } = item;
    if (method === "GET" && !match[2]) return json(200, game);
    if (method === "POST" && match[2] === "heartbeat") {
      const { card } = z.object({ card: cardNumber }).parse(body);
      const now = Math.floor(Date.now() / 1000);
      await Promise.all([
        send(
          new PutCommand({
            TableName: table,
            Item: { pk: item.pk, sk: `CARD#${card}`, card, seenAt: now, expiresAt: now + 60 },
          }),
        ),
        send(
          new UpdateCommand({
            TableName: table,
            Key: { pk: item.pk, sk: "META" },
            UpdateExpression: "SET expiresAt = :expires",
            ConditionExpression: "attribute_exists(pk)",
            ExpressionAttributeValues: { ":expires": expires() },
          }),
        ),
      ]);
      return json(200, { ok: true });
    }
    if (!authorized(item, event)) return json(403, { error: "Organizer link required." });
    if (method === "GET" && match[2] === "presence") {
      const cards: number[] = [];
      let nextKey: Record<string, unknown> | undefined;
      do {
        const result = await send(
          new QueryCommand({
            TableName: table,
            KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
            ExpressionAttributeValues: { ":pk": item.pk, ":prefix": "CARD#" },
            ConsistentRead: true,
            ExclusiveStartKey: nextKey,
          }),
        );
        cards.push(
          ...(result.Items ?? [])
            .filter((entry) => entry.seenAt >= Math.floor(Date.now() / 1000) - 25)
            .map((entry) => entry.card),
        );
        nextKey = result.LastEvaluatedKey;
      } while (nextKey);
      return json(200, { cards });
    }
    if (
      method === "PATCH" &&
      (match[2] === "draws" || match[2] === "rules" || match[2] === "reset")
    ) {
      const { version } = z.object({ version: z.number().int().min(0) }).parse(body);
      let next: Game;
      if (match[2] === "draws") {
        const input = z.object({ option: z.number().int().min(0), drawn: z.boolean() }).parse(body);
        if (input.option >= game.options.length) return json(400, { error: "Invalid option." });
        const draws = input.drawn
          ? [...game.draws.filter((entry) => entry !== input.option), input.option]
          : game.draws.filter((entry) => entry !== input.option);
        next = { ...game, draws, version: game.version + 1 };
      } else if (match[2] === "rules") {
        const input = z.object({ rules: rulesSchema }).parse(body);
        if (new Set(input.rules).size !== input.rules.length) {
          return json(400, { error: "Winning patterns must be unique." });
        }
        if (input.rules.some((rule) => !rulesForSize(game.size).includes(rule))) {
          return json(400, { error: "Invalid winning patterns for this card size." });
        }
        next = { ...game, rules: input.rules, version: game.version + 1 };
      } else {
        next = { ...game, draws: [], round: (game.round ?? 0) + 1, version: game.version + 1 };
      }
      await send(
        new UpdateCommand({
          TableName: table,
          Key: { pk: item.pk, sk: "META" },
          UpdateExpression: "SET game = :game, expiresAt = :expires",
          ConditionExpression: "game.version = :version",
          ExpressionAttributeValues: {
            ":game": next,
            ":expires": expires(),
            ":version": version,
          },
        }),
      );
      return json(200, next);
    }
    return json(404, { error: "Not found." });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return json(400, { error: error.message });
    if (error instanceof Error && error.name === "ConditionalCheckFailedException")
      return json(409, { error: "The game changed. Refresh and try again." });
    console.error("API request failed", error);
    return json(500, { error: error instanceof Error ? error.message : "The request failed." });
  }
}
