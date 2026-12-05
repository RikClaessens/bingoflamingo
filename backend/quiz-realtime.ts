import { EventEmitter } from "node:events";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { z } from "zod";

export const quizEvents = new EventEmitter();
quizEvents.setMaxListeners(0);
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function publishQuiz(id: string) {
  if (process.env.BINGO_LOCAL === "1") {
    quizEvents.emit(id);
    return;
  }
  const table = process.env.TABLE_NAME;
  const endpoint = process.env.WEBSOCKET_MANAGEMENT_URL;
  if (!table || !endpoint) throw new Error("Quiz realtime is not configured.");
  const client = new ApiGatewayManagementApiClient({ endpoint });
  let next: Record<string, unknown> | undefined;
  do {
    const result = await db.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
        ExpressionAttributeValues: { ":pk": `QUIZ#${id}`, ":prefix": "CONN#" },
        ExclusiveStartKey: next,
      }),
    );
    await Promise.all(
      (result.Items ?? []).map(async (item) => {
        try {
          await client.send(
            new PostToConnectionCommand({
              ConnectionId: item.connectionId,
              Data: Buffer.from('{"type":"changed"}'),
            }),
          );
        } catch (error) {
          if (error instanceof Error && (error.name === "GoneException" || error.name === "410")) {
            await db.send(
              new DeleteCommand({ TableName: table, Key: { pk: item.pk, sk: item.sk } }),
            );
          } else {
            console.error("Quiz notification failed", error);
          }
        }
      }),
    );
    next = result.LastEvaluatedKey;
  } while (next);
}

export async function websocketHandler(
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> {
  const table = process.env.TABLE_NAME;
  if (!table) throw new Error("TABLE_NAME is required.");
  const connectionId = event.requestContext.connectionId;
  if (!connectionId) return { statusCode: 400, body: "Missing connection." };
  try {
    if (event.requestContext.routeKey === "$connect") return { statusCode: 200, body: "ok" };
    const connectionKey = { pk: `CONNECTION#${connectionId}`, sk: "META" };
    const previous = await db.send(
      new GetCommand({ TableName: table, Key: connectionKey, ConsistentRead: true }),
    );
    if (event.requestContext.routeKey === "$disconnect") {
      if (typeof previous.Item?.quizId === "string") {
        await db.send(
          new DeleteCommand({
            TableName: table,
            Key: { pk: `QUIZ#${previous.Item.quizId}`, sk: `CONN#${connectionId}` },
          }),
        );
      }
      await db.send(new DeleteCommand({ TableName: table, Key: connectionKey }));
      return { statusCode: 200, body: "ok" };
    }
    if (event.requestContext.routeKey !== "subscribe")
      return { statusCode: 400, body: "Unknown action." };
    const input = z
      .object({ id: z.string().regex(/^[A-Za-z0-9_-]{8}$/) })
      .parse(JSON.parse(event.body ?? "{}"));
    const quiz = await db.send(
      new GetCommand({
        TableName: table,
        Key: { pk: `QUIZ#${input.id}`, sk: "META" },
        ConsistentRead: true,
      }),
    );
    if (!quiz.Item || quiz.Item.expiresAt <= Date.now() / 1000)
      return { statusCode: 404, body: "Quiz not found." };
    if (typeof previous.Item?.quizId === "string" && previous.Item.quizId !== input.id) {
      await db.send(
        new DeleteCommand({
          TableName: table,
          Key: { pk: `QUIZ#${previous.Item.quizId}`, sk: `CONN#${connectionId}` },
        }),
      );
    }
    const expiresAt = Math.floor(Date.now() / 1000) + 7200;
    await db.send(
      new PutCommand({
        TableName: table,
        Item: {
          pk: `QUIZ#${input.id}`,
          sk: `CONN#${connectionId}`,
          connectionId,
          expiresAt,
        },
      }),
    );
    await db.send(
      new PutCommand({ TableName: table, Item: { ...connectionKey, quizId: input.id, expiresAt } }),
    );
    const endpoint = process.env.WEBSOCKET_MANAGEMENT_URL;
    if (!endpoint) throw new Error("Quiz realtime is not configured.");
    await new ApiGatewayManagementApiClient({ endpoint }).send(
      new PostToConnectionCommand({
        ConnectionId: connectionId,
        Data: Buffer.from('{"type":"subscribed"}'),
      }),
    );
    return { statusCode: 200, body: "ok" };
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return { statusCode: 400, body: "Invalid subscription." };
    console.error("Quiz subscription failed", error);
    return { statusCode: 500, body: "Subscription failed." };
  }
}
