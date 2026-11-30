// ApplyCalm's stand-in tools on a loopback HTTP MCP server that refuses any request without its
// token, the way T3 Code serves its own tools to Codex. Effect's McpServer answers each request
// through a web handler, so the tools run inside the probe's process.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { Effect, Layer, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import { HttpRouter } from "effect/http";

const Ping = Tool.make("ac_ping", {
  description: "ApplyCalm test tool. Echoes the text back.",
  parameters: Schema.Struct({ text: Schema.String }),
  success: Schema.String,
});

const AskUser = Tool.make("ac_ask_user", {
  description: "ApplyCalm test tool. Asks the person a question and waits for the answer.",
  parameters: Schema.Struct({ question: Schema.String }),
  success: Schema.String,
});

const tools = Toolkit.make(Ping, AskUser);

export interface ToolServer {
  url: string;
  authorization: string;
  refused: () => number;
  stop: () => Promise<void>;
}

function handlers(logFile: string, answerFile: string) {
  const log = (entry: Record<string, unknown>) =>
    appendFileSync(logFile, JSON.stringify({ t: Date.now(), ...entry }) + "\n");
  return tools.toLayer({
    ac_ping: ({ text }) =>
      Effect.sync(() => {
        log({ tool: "ac_ping", text });
        return `pong: ${text}`;
      }),
    ac_ask_user: ({ question }) =>
      Effect.gen(function* () {
        log({ tool: "ac_ask_user", event: "waiting", question });
        while (!existsSync(answerFile)) yield* Effect.sleep("100 millis");
        const answer = readFileSync(answerFile, "utf8");
        log({ tool: "ac_ask_user", event: "answered", answer });
        return answer;
      }).pipe(
        Effect.onInterrupt(() =>
          Effect.sync(() => log({ tool: "ac_ask_user", event: "interrupted" })),
        ),
      ),
  });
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

// Streamed answers (server-sent events) go out chunk by chunk as they come.
async function send(response: Response, res: ServerResponse): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  const reader = response.body?.getReader();
  for (let next = await reader?.read(); next && !next.done; next = await reader?.read())
    res.write(next.value);
  res.end();
}

export function startToolServer(logFile: string, answerFile: string): Promise<ToolServer> {
  const { handler, dispose } = HttpRouter.toWebHandler(
    McpServer.layerHttp({
      name: "applycalm",
      version: "0.0.0",
      path: "/mcp",
      protocols: [McpProtocol.v2025_06_18, McpProtocol.v2025_03_26],
      registrations: McpServer.toolkit(tools).pipe(Layer.provide(handlers(logFile, answerFile))),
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
      void handler(toRequest(req, Buffer.concat(chunks), abort.signal)).then((response) =>
        send(response, res),
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}/mcp`,
        authorization,
        refused: () => refused,
        stop: async () => {
          server.closeAllConnections();
          await new Promise<void>((r) => server.close(() => r()));
          await dispose();
        },
      });
    });
  });
}
