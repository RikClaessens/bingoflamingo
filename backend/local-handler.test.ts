import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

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
