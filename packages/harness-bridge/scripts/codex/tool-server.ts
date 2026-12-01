// ApplyCalm's stand-in tool on a loopback HTTP MCP server that refuses a request without its
// token, as T3 Code serves its own tools to Codex. Ported from spikes/codex-lockdown.
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Effect, Layer, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import { HttpRouter } from "effect/http";

const Ping = Tool.make("ac_ping", {
  description: "ApplyCalm test tool. Echoes the text back.",
  parameters: Schema.Struct({ text: Schema.String }),
  success: Schema.String,
});
const tools = Toolkit.make(Ping);

export interface ToolServer {
  readonly url: string;
  readonly authorization: string;
  /** The text of each ac_ping call that ran. */
  readonly pings: readonly string[];
  /** How many requests came without the token. */
  readonly refused: () => number;
  readonly stop: () => Promise<void>;
}

// node:http to a web Request, so a closed connection aborts the request's handler.
function toRequest(req: IncomingMessage, body: Buffer, signal: AbortSignal): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers))
    if (typeof value === "string") headers.set(key, value);
  return new Request(`http://127.0.0.1${req.url ?? "/"}`, {
    method: req.method ?? "GET",
    headers,
    ...(body.length > 0 ? { body: new Uint8Array(body) } : {}),
    signal,
  });
}

// Streamed answers go out chunk by chunk as they come.
async function send(response: Response, res: ServerResponse): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  const reader = response.body?.getReader();
  for (
    let next = await reader?.read();
    next !== undefined && !next.done;
    next = await reader?.read()
  )
    res.write(next.value);
  res.end();
}

/** Starts the server on a free loopback port, with a new token. */
export function startToolServer(): Promise<ToolServer> {
  const pings: string[] = [];
  const handlers = tools.toLayer({
    ac_ping: ({ text }) =>
      Effect.sync(() => {
        pings.push(text);
        return `pong: ${text}`;
      }),
  });
  const { handler, dispose } = HttpRouter.toWebHandler(
    McpServer.layerHttp({
      name: "applycalm",
      version: "0.0.0",
      path: "/mcp",
      protocols: [McpProtocol.v2025_06_18, McpProtocol.v2025_03_26],
      registrations: McpServer.toolkit(tools).pipe(Layer.provide(handlers)),
    }),
    { disableLogger: true },
  );
  const authorization = `Bearer ${randomBytes(32).toString("base64url")}`;
  let refused = 0;
  const server = createServer((req, res) => {
    if (req.headers.authorization !== authorization) {
      refused += 1;
      res.writeHead(401).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const abort = new AbortController();
      res.on("close", () => abort.abort());
      handler(toRequest(req, Buffer.concat(chunks), abort.signal))
        .then((response) => send(response, res))
        .catch((error: unknown) => {
          res.destroy(error instanceof Error ? error : new Error(String(error)));
        });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}/mcp`,
        authorization,
        pings,
        refused: () => refused,
        stop: async () => {
          server.closeAllConnections();
          await new Promise<void>((done) => server.close(() => done()));
          await dispose();
        },
      });
    });
  });
}
