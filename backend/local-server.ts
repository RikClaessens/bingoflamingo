import { createServer } from "node:http";
import { once } from "node:events";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import type { ViteDevServer } from "vite";
import { WebSocketServer } from "ws";
import { quizEvents } from "./quiz-realtime.ts";

process.env.BINGO_LOCAL = "1";
const apiPort = Number(process.env.BINGO_LOCAL_API_PORT ?? "8787");
const frontendPort = Number(process.env.BINGO_LOCAL_FRONTEND_PORT ?? "3000");
process.env.BINGO_API_URL = `http://127.0.0.1:${apiPort}`;
const { handler } = await import("./handler.ts");
const { createServer: createViteServer } = await import("vite");

const api = createServer(async (request, response) => {
  try {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      length += buffer.length;
      if (length > 256 * 1024) {
        response.writeHead(413, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "Request is too large." }));
        return;
      }
      chunks.push(buffer);
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1:8787");
    const method = request.method ?? "GET";
    const headers = Object.fromEntries(
      Object.entries(request.headers).map(([name, value]) => [
        name,
        Array.isArray(value) ? value.join(",") : value,
      ]),
    );
    const event: APIGatewayProxyEventV2 = {
      version: "2.0",
      routeKey: "$default",
      rawPath: url.pathname,
      rawQueryString: url.search.slice(1),
      headers,
      requestContext: {
        accountId: "local",
        apiId: "local",
        domainName: "localhost",
        domainPrefix: "local",
        http: {
          method,
          path: url.pathname,
          protocol: "HTTP/1.1",
          sourceIp: "127.0.0.1",
          userAgent: headers["user-agent"] ?? "",
        },
        requestId: "local",
        routeKey: "$default",
        stage: "$default",
        time: new Date().toISOString(),
        timeEpoch: Date.now(),
      },
      isBase64Encoded: false,
      body: Buffer.concat(chunks).toString("utf8"),
    };
    const result = await handler(event);
    response.writeHead(
      result.statusCode ?? 200,
      Object.fromEntries(
        Object.entries(result.headers ?? {}).map(([name, value]) => [name, String(value)]),
      ),
    );
    response.end(result.body ?? "");
  } catch (error) {
    console.error("Local API request failed", error);
    response.writeHead(500, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "Local API request failed." }));
  }
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
api.on("upgrade", (request, socket, head) => {
  if (request.url !== "/socket") {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(request, socket, head, (client) => {
    let subscribed: string | undefined;
    const changed = () => {
      if (client.readyState === client.OPEN) client.send('{"type":"changed"}');
    };
    client.on("message", (data) => {
      try {
        const value: unknown = JSON.parse(data.toString());
        if (
          typeof value !== "object" ||
          value === null ||
          !("id" in value) ||
          typeof value.id !== "string" ||
          !/^[A-Za-z0-9_-]{8}$/.test(value.id)
        )
          throw new Error("Invalid subscription.");
        if (subscribed) quizEvents.off(subscribed, changed);
        subscribed = value.id;
        quizEvents.on(subscribed, changed);
        client.send('{"type":"subscribed"}');
      } catch {
        client.close(1008, "Invalid subscription.");
      }
    });
    client.on("close", () => {
      if (subscribed) quizEvents.off(subscribed, changed);
    });
    client.on("error", (error) => console.error("Quiz socket failed", error));
  });
});
api.listen(apiPort, "127.0.0.1");
await once(api, "listening");
let vite: ViteDevServer;
try {
  vite = await createViteServer({
    configFile: "vite.config.ts",
    server: { host: "127.0.0.1", port: frontendPort, strictPort: true },
  });
  await vite.listen();
  console.log(`Local: http://localhost:${frontendPort}/`);
} catch (error) {
  api.close();
  throw error;
}
async function shutdown() {
  await vite.close();
  for (const client of sockets.clients) client.close();
  sockets.close();
  api.close();
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
