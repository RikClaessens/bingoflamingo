import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { GetCommand, PutCommand, QueryCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { PostToConnectionCommand } from "@aws-sdk/client-apigatewaymanagementapi";
import type { APIGatewayProxyEvent } from "aws-lambda";

const mocks = vi.hoisted(() => ({ db: vi.fn(), post: vi.fn() }));
vi.mock("@aws-sdk/lib-dynamodb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/lib-dynamodb")>();
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mocks.db }) } };
});
vi.mock("@aws-sdk/client-apigatewaymanagementapi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-apigatewaymanagementapi")>();
  return {
    ...actual,
    ApiGatewayManagementApiClient: class {
      send = mocks.post;
    },
  };
});
import { publishQuiz, websocketHandler } from "./quiz-realtime";

function socketEvent(routeKey: string, body?: string): APIGatewayProxyEvent {
  return {
    body: body ?? null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "POST",
    isBase64Encoded: false,
    path: "/",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    resource: "",
    requestContext: {
      accountId: "test",
      apiId: "test",
      authorizer: {},
      protocol: "HTTP/1.1",
      httpMethod: "POST",
      identity: {} as APIGatewayProxyEvent["requestContext"]["identity"],
      path: "/",
      stage: "live",
      requestId: "request",
      requestTimeEpoch: Date.now(),
      resourceId: "",
      resourcePath: "",
      routeKey,
      connectionId: "conn",
    },
  };
}
beforeEach(() => {
  vi.stubEnv("TABLE_NAME", "test");
  vi.stubEnv("BINGO_LOCAL", "0");
  vi.stubEnv("WEBSOCKET_MANAGEMENT_URL", "https://example.test/live");
  mocks.db.mockReset();
  mocks.post.mockReset();
});
afterAll(() => vi.unstubAllEnvs());
it("subscribes only to existing quizzes and removes connections on disconnect", async () => {
  mocks.db.mockImplementation((command: unknown) => {
    if (command instanceof GetCommand && command.input.Key?.pk === "QUIZ#abcdefgh")
      return Promise.resolve({ Item: { expiresAt: Math.floor(Date.now() / 1000) + 60 } });
    return Promise.resolve({});
  });
  expect(
    (await websocketHandler(socketEvent("subscribe", JSON.stringify({ id: "abcdefgh" }))))
      .statusCode,
  ).toBe(200);
  expect(mocks.db.mock.calls.filter(([command]) => command instanceof PutCommand)).toHaveLength(2);
  expect(mocks.post).toHaveBeenCalledOnce();
  expect(
    (await websocketHandler(socketEvent("subscribe", JSON.stringify({ id: "missing1" }))))
      .statusCode,
  ).toBe(404);
  mocks.db.mockImplementation((command: unknown) =>
    command instanceof GetCommand
      ? Promise.resolve({ Item: { quizId: "abcdefgh" } })
      : Promise.resolve({}),
  );
  expect((await websocketHandler(socketEvent("$disconnect"))).statusCode).toBe(200);
  expect(mocks.db.mock.calls.filter(([command]) => command instanceof DeleteCommand)).toHaveLength(
    2,
  );
});
it("notifies subscribers and removes expired connections", async () => {
  mocks.db.mockImplementation((command: unknown) =>
    command instanceof QueryCommand
      ? Promise.resolve({
          Items: [
            { pk: "QUIZ#abcdefgh", sk: "CONN#old", connectionId: "old" },
            { pk: "QUIZ#abcdefgh", sk: "CONN#ok", connectionId: "ok" },
          ],
        })
      : Promise.resolve({}),
  );
  mocks.post.mockImplementation((command: PostToConnectionCommand) =>
    command.input.ConnectionId === "old"
      ? Promise.reject(Object.assign(new Error("gone"), { name: "GoneException" }))
      : Promise.resolve({}),
  );
  await publishQuiz("abcdefgh");
  expect(mocks.post).toHaveBeenCalledTimes(2);
  expect(
    mocks.db.mock.calls.some(
      ([command]) => command instanceof DeleteCommand && command.input.Key?.sk === "CONN#old",
    ),
  ).toBe(true);
});
