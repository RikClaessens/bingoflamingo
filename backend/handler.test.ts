import { createHash } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { numberOptions, type Game } from "../shared/game";

const mocks = vi.hoisted(() => ({ send: vi.fn(), ssmSend: vi.fn() }));
vi.mock("@aws-sdk/lib-dynamodb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/lib-dynamodb")>();
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mocks.send }) } };
});
vi.mock("@aws-sdk/client-ssm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-ssm")>();
  return {
    ...actual,
    SSMClient: class {
      send = mocks.ssmSend;
    },
  };
});

const id = "fab48b67-dab2-485f-9f22-d5dc32566a67";
const token = "secret-organizer-token";
const game: Game = {
  id,
  title: "Party",
  type: "numbers",
  size: 4,
  options: numberOptions(4),
  rules: ["row"],
  names: [],
  draws: [1],
  version: 3,
  createdAt: "2026-01-01T00:00:00Z",
};
const item = {
  pk: `GAME#${id}`,
  sk: "META",
  game,
  tokenHash: createHash("sha256").update(token).digest("hex"),
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};
let handler: typeof import("./handler").handler;
function event(
  method: string,
  path: string,
  body?: unknown,
  organizer?: string,
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: `/api${path}`,
    rawQueryString: "",
    headers: organizer ? { "x-organizer-token": organizer } : {},
    requestContext: {
      accountId: "test",
      apiId: "test",
      domainName: "test",
      domainPrefix: "test",
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "test", userAgent: "test" },
      requestId: "test",
      routeKey: "$default",
      stage: "$default",
      time: "",
      timeEpoch: 0,
    },
    isBase64Encoded: false,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}
beforeAll(async () => {
  vi.stubEnv("TABLE_NAME", "test");
  vi.stubEnv("YOUTUBE_KEY_PARAMETER", "/test/youtube-key");
  ({ handler } = await import("./handler"));
});
beforeEach(() => {
  mocks.send.mockReset();
  mocks.ssmSend.mockReset();
  mocks.send.mockImplementation((command: unknown) => {
    if (command instanceof GetCommand) return Promise.resolve({ Item: item });
    if (command instanceof QueryCommand) return Promise.resolve({ Items: [] });
    return Promise.resolve({});
  });
});
describe("game API", () => {
  it("creates a game without storing or exposing its organizer token in the game", async () => {
    const result = await handler(
      event("POST", "/games", {
        title: "Party",
        type: "numbers",
        size: 4,
        options: [],
        rules: ["row"],
        names: [],
      }),
    );
    expect(result.statusCode).toBe(201);
    const payload = JSON.parse(result.body ?? "{}");
    const put = mocks.send.mock.calls.find(
      ([command]) => command instanceof PutCommand,
    )?.[0] as PutCommand;
    expect(put.input.Item?.tokenHash).toBe(
      createHash("sha256").update(payload.token).digest("hex"),
    );
    expect(JSON.stringify(put.input.Item)).not.toContain(payload.token);
    expect(payload.game).not.toHaveProperty("tokenHash");
    expect(payload.game.options).toHaveLength(75);
  });
  it.each([50, 75, 100])("creates number games with exactly %i numbers", async (numberCount) => {
    const result = await handler(
      event("POST", "/games", {
        title: "Numbers",
        type: "numbers",
        size: 5,
        options: [],
        rules: ["lines"],
        names: [],
        numberCount,
      }),
    );
    expect(result.statusCode).toBe(201);
    const payload = JSON.parse(result.body ?? "{}");
    expect(payload.game.options).toEqual(
      Array.from({ length: numberCount }, (_, index) => String(index + 1)),
    );
    expect(payload.game).not.toHaveProperty("cardLayout");
  });
  it("rejects 50 numbers for a 6×6 card", async () => {
    const result = await handler(
      event("POST", "/games", {
        title: "Numbers",
        type: "numbers",
        size: 6,
        options: [],
        rules: ["lines"],
        names: [],
        numberCount: 50,
      }),
    );
    expect(result.statusCode).toBe(400);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("saves edited Spotify labels alongside the original song metadata", async () => {
    const spotifyTracks = numberOptions(4).map((number, index) => ({
      id: String(index).padStart(22, "0"),
      title: `Song ${number}`,
      artists: ["Artist"],
    }));
    const options = spotifyTracks.map((track) => `${track.title} - Artist`);
    options[0] = "A custom bingo label";
    const result = await handler(
      event("POST", "/games", {
        title: "Music",
        type: "spotify",
        size: 4,
        options,
        rules: ["lines"],
        names: [],
        playlistId: "3cEYpjA9oz9GiPac4AsH4n",
        spotifyTracks,
      }),
    );
    expect(result.statusCode).toBe(201);
    const stored = mocks.send.mock.calls.find(([command]) => command instanceof PutCommand)?.[0]
      .input.Item.game;
    expect(stored.options).toEqual(options);
    expect(stored.spotifyTracks).toEqual(spotifyTracks);
    expect(stored.cardLayout).toBe("balanced-music-v1");
  });
  it("requires the secret for presence and draw changes", async () => {
    expect((await handler(event("GET", `/games/${id}/presence`))).statusCode).toBe(403);
    expect(
      (
        await handler(
          event("PATCH", `/games/${id}/draws`, { version: 3, option: 2, drawn: true }, "wrong"),
        )
      ).statusCode,
    ).toBe(403);
    expect(mocks.send.mock.calls.some(([command]) => command instanceof UpdateCommand)).toBe(false);
  });
  it("uses a version condition and reports concurrent edits", async () => {
    mocks.send.mockImplementation((command: unknown) => {
      if (command instanceof GetCommand) return Promise.resolve({ Item: item });
      if (command instanceof UpdateCommand)
        return Promise.reject(
          Object.assign(new Error("conflict"), { name: "ConditionalCheckFailedException" }),
        );
      return Promise.resolve({});
    });
    const result = await handler(
      event("PATCH", `/games/${id}/draws`, { version: 2, option: 2, drawn: true }, token),
    );
    expect(result.statusCode).toBe(409);
    const update = mocks.send.mock.calls.find(
      ([command]) => command instanceof UpdateCommand,
    )?.[0] as UpdateCommand;
    expect(update.input.ConditionExpression).toBe("game.version = :version");
    expect(update.input.ExpressionAttributeValues?.[":version"]).toBe(2);
  });
  it("records heartbeats and extends the game's retention", async () => {
    const result = await handler(event("POST", `/games/${id}/heartbeat`, { card: 2 }));
    expect(result.statusCode).toBe(200);
    const put = mocks.send.mock.calls.find(
      ([command]) => command instanceof PutCommand,
    )?.[0] as PutCommand;
    expect(put.input.Item?.sk).toBe("CARD#2");
    expect(put.input.Item?.expiresAt - put.input.Item?.seenAt).toBe(60);
    expect(mocks.send.mock.calls.some(([command]) => command instanceof UpdateCommand)).toBe(true);
  });
  it("updates winning patterns without changing past draws", async () => {
    const result = await handler(
      event("PATCH", `/games/${id}/rules`, { version: 3, rules: ["column", "full"] }, token),
    );
    expect(result.statusCode).toBe(200);
    const updated = JSON.parse(result.body ?? "{}");
    expect(updated.rules).toEqual(["column", "full"]);
    expect(updated.draws).toEqual([1]);
    const update = mocks.send.mock.calls.find(
      ([command]) => command instanceof UpdateCommand,
    )?.[0] as UpdateCommand;
    expect(update.input.ExpressionAttributeValues?.[":version"]).toBe(3);
    expect(
      (await handler(event("PATCH", `/games/${id}/rules`, { version: 3, rules: [] }, token)))
        .statusCode,
    ).toBe(400);
    expect(
      (await handler(event("PATCH", `/games/${id}/rules`, { version: 3, rules: ["row"] })))
        .statusCode,
    ).toBe(403);
  });
  it("accepts multiple-line thresholds and rejects thresholds outside the card size", async () => {
    const result = await handler(
      event("PATCH", `/games/${id}/rules`, { version: 3, rules: ["lines-2"] }, token),
    );
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body ?? "{}")).toMatchObject({
      draws: game.draws,
      rules: ["lines-2"],
      version: 4,
    });
    expect(
      (await handler(event("PATCH", `/games/${id}/rules`, { version: 3, rules: ["row-4"] }, token)))
        .statusCode,
    ).toBe(400);
  });
  it("resets draws and advances the round with an authorized conditional write", async () => {
    const denied = await handler(event("PATCH", `/games/${id}/reset`, { version: 3 }));
    expect(denied.statusCode).toBe(403);
    expect(mocks.send.mock.calls.some(([command]) => command instanceof UpdateCommand)).toBe(false);
    const result = await handler(event("PATCH", `/games/${id}/reset`, { version: 3 }, token));
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body ?? "{}")).toEqual({
      ...game,
      draws: [],
      version: 4,
      round: 1,
    });
    const update = mocks.send.mock.calls.find(
      ([command]) => command instanceof UpdateCommand,
    )?.[0] as UpdateCommand;
    expect(update.input.ConditionExpression).toBe("game.version = :version");
    expect(update.input.ExpressionAttributeValues?.[":version"]).toBe(3);
    mocks.send.mockImplementation((command: unknown) => {
      if (command instanceof GetCommand) return Promise.resolve({ Item: item });
      if (command instanceof UpdateCommand)
        return Promise.reject(
          Object.assign(new Error("conflict"), { name: "ConditionalCheckFailedException" }),
        );
      return Promise.resolve({});
    });
    expect(
      (await handler(event("PATCH", `/games/${id}/reset`, { version: 2 }, token))).statusCode,
    ).toBe(409);
  });
  it("reports when YouTube credentials have not been configured", async () => {
    mocks.ssmSend.mockRejectedValue(
      Object.assign(new Error("missing"), { name: "ParameterNotFound" }),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = await handler(event("POST", "/youtube", { playlistId: "playlist" }));
      expect(result.statusCode).toBe(500);
      expect(JSON.parse(result.body ?? "{}").error).toBe("YouTube API key is not configured.");
    } finally {
      log.mockRestore();
    }
  });
  it("reports missing Spotify credentials without calling Spotify", async () => {
    vi.stubEnv("SPOTIFY_CLIENT_ID_PARAMETER", "/test/spotify-client-id");
    vi.stubEnv("SPOTIFY_CLIENT_SECRET_PARAMETER", "/test/spotify-client-secret");
    mocks.ssmSend.mockRejectedValue(
      Object.assign(new Error("missing"), { name: "ParameterNotFound" }),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = await handler(
        event("POST", "/spotify", { playlistId: "3cEYpjA9oz9GiPac4AsH4n" }),
      );
      expect(result.statusCode).toBe(500);
      expect(JSON.parse(result.body ?? "{}").error).toBe("Spotify credentials are not configured.");
    } finally {
      log.mockRestore();
    }
  });
});
