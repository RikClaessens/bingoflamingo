import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { afterEach, describe, expect, it } from "vitest";
import { LocalStore } from "./local-store";

let directory = "";
let file = "";
afterEach(async () => {
  if (file) await unlink(file);
  if (directory) await rmdir(directory);
  file = "";
  directory = "";
});

describe("local game storage", () => {
  it("persists games across restarts and enforces conditional writes", async () => {
    directory = await mkdtemp(join(tmpdir(), "bingoflamingo-"));
    file = join(directory, "games.json");
    const store = await LocalStore.open(file);
    const key = { pk: "GAME#test", sk: "META" };
    const item = { ...key, game: { version: 1 }, expiresAt: Math.floor(Date.now() / 1000) + 3600 };
    await store.put(
      new PutCommand({
        TableName: "local",
        Item: item,
        ConditionExpression: "attribute_not_exists(pk)",
      }),
    );
    await expect(
      store.put(
        new PutCommand({
          TableName: "local",
          Item: item,
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      ),
    ).rejects.toMatchObject({ name: "ConditionalCheckFailedException" });
    const update = (version: number) =>
      new UpdateCommand({
        TableName: "local",
        Key: key,
        ConditionExpression: "game.version = :version",
        ExpressionAttributeValues: {
          ":version": version,
          ":game": { version: 2 },
          ":expires": item.expiresAt,
        },
      });
    const results = await Promise.allSettled([store.update(update(1)), store.update(update(1))]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    await store.put(
      new PutCommand({ TableName: "local", Item: { pk: key.pk, sk: "CARD#1", card: 1 } }),
    );
    const reopened = await LocalStore.open(file);
    expect(
      (await reopened.get(new GetCommand({ TableName: "local", Key: key }))).Item?.game,
    ).toEqual({ version: 2 });
    expect(
      (
        await reopened.query(
          new QueryCommand({
            TableName: "local",
            ExpressionAttributeValues: { ":pk": key.pk, ":prefix": "CARD#" },
          }),
        )
      ).Items,
    ).toHaveLength(1);
  });
});
