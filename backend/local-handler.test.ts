import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { cardOptions, numberOptions } from "../shared/game";

let handler: typeof import("./handler").handler;
let directory: string;
function event(
  method: string,
  path: string,
  body: unknown,
  token?: string,
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: `/api${path}`,
    rawQueryString: "",
    headers: token ? { "x-organizer-token": token } : {},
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
    body: JSON.stringify(body),
  };
}
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "bingo-reset-test-"));
  vi.stubEnv("BINGO_LOCAL", "1");
  vi.stubEnv("BINGO_LOCAL_DATA", join(directory, "games.json"));
  ({ handler } = await import("./handler"));
});
afterAll(async () => {
  if (directory) {
    await rm(join(directory, "games.json"), { force: true });
    await rmdir(directory);
  }
  vi.unstubAllEnvs();
});

it("resets a local game once and rejects a concurrent stale reset", async () => {
  const created = await handler(
    event("POST", "/games", {
      title: "Test",
      type: "numbers",
      size: 4,
      options: [],
      names: ["Player"],
      rules: ["column"],
    }),
  );
  const { game, token } = JSON.parse(created.body ?? "{}");
  const path = `/games/${game.id}`;
  const drawn = await handler(
    event("PATCH", `${path}/draws`, { version: 0, option: 1, drawn: true }, token),
  );
  expect(drawn.statusCode).toBe(200);
  const resets = await Promise.all([
    handler(event("PATCH", `${path}/reset`, { version: 1 }, token)),
    handler(event("PATCH", `${path}/reset`, { version: 1 }, token)),
  ]);
  expect(resets.map((result) => result.statusCode).sort()).toEqual([200, 409]);
  const current = await handler(event("GET", path, {}));
  expect(JSON.parse(current.body ?? "{}")).toMatchObject({
    draws: [],
    round: 1,
    version: 2,
    names: ["Player"],
    rules: ["column"],
    options: game.options,
  });
});

it("persists balanced music card layouts across reads and resets", async () => {
  const options = numberOptions(4).map((value) => `Song ${value}`);
  const created = await handler(
    event("POST", "/games", {
      title: "Music",
      type: "youtube",
      size: 4,
      options,
      rules: ["lines"],
      names: ["A", "B", "C"],
      playlistId: "playlist",
      videoIds: options.map((_, index) => `video_${index}`),
    }),
  );
  expect(created.statusCode).toBe(201);
  const { game, token } = JSON.parse(created.body ?? "{}");
  expect(game.cardLayout).toBe("balanced-music-v1");
  const card = cardOptions(game, 1);
  const loaded = JSON.parse((await handler(event("GET", `/games/${game.id}`, {}))).body ?? "{}");
  expect(cardOptions(loaded, 1)).toEqual(card);
  const reset = await handler(event("PATCH", `/games/${game.id}/reset`, { version: 0 }, token));
  expect(reset.statusCode).toBe(200);
  expect(cardOptions(JSON.parse(reset.body ?? "{}"), 1)).toEqual(card);
});

it("edits player slots without changing balanced cards or accepting stale writes", async () => {
  const options = numberOptions(4).map((value) => `Song ${value}`);
  const created = await handler(
    event("POST", "/games", {
      title: "Music",
      type: "youtube",
      size: 4,
      options,
      rules: ["lines"],
      names: ["First", "Second", "Third"],
      playlistId: "playlist",
      videoIds: options.map((_, index) => `video_${index}`),
    }),
  );
  const { game, token } = JSON.parse(created.body ?? "{}");
  const path = `/games/${game.id}`;
  const cards = [1, 2, 3, 4].map((number) => cardOptions(game, number));
  expect(
    (await handler(event("PATCH", `${path}/players`, { version: 0, names: ["X"] }))).statusCode,
  ).toBe(403);
  expect(
    (await handler(event("PATCH", `${path}/players`, { version: 0, names: ["X"] }, token)))
      .statusCode,
  ).toBe(400);
  expect(
    (
      await handler(
        event("PATCH", `${path}/players`, { version: 0, names: Array(101).fill("X") }, token),
      )
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await handler(
        event("PATCH", `${path}/players`, { version: 0, names: ["X".repeat(81), "", ""] }, token),
      )
    ).statusCode,
  ).toBe(400);
  const updated = await handler(
    event(
      "PATCH",
      `${path}/players`,
      {
        version: 0,
        names: [" Renamed ", "", "Third", "New"],
      },
      token,
    ),
  );
  expect(updated.statusCode).toBe(200);
  const saved = JSON.parse(updated.body ?? "{}");
  expect(saved).toMatchObject({
    names: ["Renamed", "", "Third", "New"],
    cardGroupSize: 3,
    version: 1,
    draws: [],
  });
  expect([1, 2, 3, 4].map((number) => cardOptions(saved, number))).toEqual(cards);
  expect(
    (
      await handler(
        event("PATCH", `${path}/players`, { version: 0, names: ["Stale", "", "Third"] }, token),
      )
    ).statusCode,
  ).toBe(409);
  const read = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
  expect(read.names).toEqual(saved.names);
  expect([1, 2, 3, 4].map((number) => cardOptions(read, number))).toEqual(cards);
});

it.each([[[]], [["First"]]])(
  "preserves balanced layouts when adding players to initial names %j",
  async (names) => {
    const options = numberOptions(4).map((value) => `Song ${value}`);
    const created = await handler(
      event("POST", "/games", {
        title: "Music",
        type: "youtube",
        size: 4,
        options,
        rules: ["lines"],
        names,
        playlistId: "playlist",
        videoIds: options.map((_, index) => `video_${index}`),
      }),
    );
    const { game, token } = JSON.parse(created.body ?? "{}");
    const cards = [1, 2, 20, 21].map((number) => cardOptions(game, number));
    const response = await handler(
      event(
        "PATCH",
        `/games/${game.id}/players`,
        { version: 0, names: ["First", "Second"] },
        token,
      ),
    );
    expect(response.statusCode).toBe(200);
    const saved = JSON.parse(response.body ?? "{}");
    expect(saved.cardGroupSize).toBe(20);
    expect([1, 2, 20, 21].map((number) => cardOptions(saved, number))).toEqual(cards);
  },
);
