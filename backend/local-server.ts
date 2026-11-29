import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import type { ViteDevServer } from "vite";

process.env.BINGO_LOCAL = "1";
process.env.BINGO_API_URL = "http://127.0.0.1:8787";
const { handler } = await import("./handler.ts");
const { createServer: createViteServer } = await import("vite");
const playerHtml = await readFile(new URL("../public/player/youtube.html", import.meta.url));
const player = createServer((request, response) => {
  if (request.method !== "GET" || request.url?.split("?")[0] !== "/player/youtube.html") {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("Not found.");
    return;
  }
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "referrer-policy": "strict-origin-when-cross-origin",
    "content-security-policy":
      "default-src 'none'; script-src 'unsafe-inline' https://www.youtube.com https://s.ytimg.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; base-uri 'none'",
  });
  response.end(playerHtml);
});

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
api.listen(8787, "127.0.0.1");
await once(api, "listening");
let vite: ViteDevServer;
try {
  player.listen(8788, process.env.BINGO_PLAYER_HOST ?? "127.0.0.1");
  await once(player, "listening");
  vite = await createViteServer({
    configFile: "vite.config.ts",
    server: { host: "127.0.0.1", port: 3000, strictPort: true },
  });
  await vite.listen();
  vite.printUrls();
} catch (error) {
  player.close();
  api.close();
  throw error;
}
async function shutdown() {
  await vite.close();
  player.close();
  api.close();
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
