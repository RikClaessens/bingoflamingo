import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  GetCommand,
  GetCommandOutput,
  PutCommand,
  PutCommandOutput,
  QueryCommand,
  QueryCommandOutput,
  UpdateCommand,
  UpdateCommandOutput,
} from "@aws-sdk/lib-dynamodb";

type Item = Record<string, unknown> & { pk: string; sk: string };
const itemKey = (pk: string, sk: string) => `${pk}\0${sk}`;
function key(value: Record<string, unknown> | undefined): string {
  if (typeof value?.pk !== "string" || typeof value.sk !== "string")
    throw new Error("Invalid local database key.");
  return itemKey(value.pk, value.sk);
}
function conflict(): Error {
  return Object.assign(new Error("Conditional write failed."), {
    name: "ConditionalCheckFailedException",
  });
}

export class LocalStore {
  private items = new Map<string, Item>();
  private pending: Promise<void> = Promise.resolve();
  private path: string;

  private constructor(path: string) {
    this.path = path;
  }

  static async open(path: string) {
    const store = new LocalStore(path);
    let data: string;
    try {
      data = await readFile(path, "utf8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return store;
      throw error;
    }
    const entries: unknown = JSON.parse(data);
    if (!Array.isArray(entries)) throw new Error("Local game data is invalid.");
    for (const entry of entries) {
      if (
        typeof entry !== "object" ||
        entry === null ||
        typeof entry.pk !== "string" ||
        typeof entry.sk !== "string"
      )
        throw new Error("Local game data is invalid.");
      store.items.set(key(entry), entry as Item);
    }
    if (
      [...store.items.values()].some(
        (item) => typeof item.expiresAt === "number" && item.expiresAt <= Date.now() / 1000,
      )
    ) {
      await store.mutate(() => undefined);
    }
    return store;
  }

  private async mutate<T>(change: (items: Map<string, Item>) => T): Promise<T> {
    const operation = this.pending.then(async () => {
      const next = new Map(this.items);
      for (const [id, item] of next) {
        if (typeof item.expiresAt === "number" && item.expiresAt <= Date.now() / 1000)
          next.delete(id);
      }
      const result = change(next);
      await mkdir(dirname(this.path), { recursive: true });
      const temp = `${this.path}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, JSON.stringify([...next.values()]), { mode: 0o600 });
        await rename(temp, this.path);
      } catch (error) {
        try {
          await unlink(temp);
        } catch (cleanup) {
          if (!(cleanup instanceof Error && "code" in cleanup && cleanup.code === "ENOENT"))
            console.error("Could not remove local database temporary file", cleanup);
        }
        throw error;
      }
      this.items = next;
      return result;
    });
    this.pending = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  async get(command: GetCommand): Promise<GetCommandOutput> {
    await this.pending;
    return { $metadata: {}, Item: this.items.get(key(command.input.Key)) };
  }

  async put(command: PutCommand): Promise<PutCommandOutput> {
    return this.mutate((items) => {
      const value = command.input.Item;
      if (!value) throw new Error("Missing local database item.");
      const id = key(value);
      if (command.input.ConditionExpression && items.has(id)) throw conflict();
      items.set(id, value as Item);
      return { $metadata: {} };
    });
  }

  async update(command: UpdateCommand): Promise<UpdateCommandOutput> {
    return this.mutate((items) => {
      const id = key(command.input.Key);
      const item = items.get(id);
      if (!item) throw conflict();
      const values = command.input.ExpressionAttributeValues ?? {};
      if (command.input.ConditionExpression === "game.version = :version") {
        const game = item.game;
        if (
          typeof game !== "object" ||
          game === null ||
          !("version" in game) ||
          game.version !== values[":version"]
        )
          throw conflict();
      }
      items.set(id, {
        ...item,
        expiresAt: values[":expires"],
        ...(values[":game"] ? { game: values[":game"] } : {}),
      });
      return { $metadata: {} };
    });
  }

  async query(command: QueryCommand): Promise<QueryCommandOutput> {
    await this.pending;
    const values = command.input.ExpressionAttributeValues ?? {};
    return {
      $metadata: {},
      Items: [...this.items.values()].filter(
        (item) => item.pk === values[":pk"] && item.sk.startsWith(String(values[":prefix"])),
      ),
    };
  }
}
