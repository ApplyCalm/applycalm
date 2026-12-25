// Where the person's agents outside ApplyCalm reach it: one address on this computer alone, on a
// port of its own and with a key of its own, apart from the server of a turn (ARCHITECTURE §3.7).
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Redacted } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter } from "effect/http";
import { type OutsideCalls, outsideTools } from "./outside.ts";
import { send, toRequest } from "./server.ts";

const PATH = "/mcp";
const HOME = "127.0.0.1";
/** The longest message it takes. A proposal at every limit is a tenth of it. */
export const BODY_MOST = 64 * 1024;
/** The length of a key: 32 random bytes in base64url. */
export const TOKEN_LENGTH = 43;
/** How long a caller has to send its request. A caller with no key can hold a connection open. */
const SENDS_MS = 10_000;
/** Agents that start and leave without a word keep a session each, so the oldest go. */
const SESSIONS_MOST = 50;

export interface OutsideServer {
  /** The address the person gives their agent. */
  readonly url: string;
  /** Stops listening and cuts every connection at once. */
  readonly stop: () => Promise<void>;
}

interface Outside {
  readonly port: number;
  readonly token: Redacted.Redacted;
  readonly calls: OutsideCalls;
}

const digestOf = (text: string) => createHash("sha256").update(text).digest();

/**
 * Why a request is refused before anything of it is read, or undefined. The host comes first: a web
 * page whose name was pointed at this computer still sends its own. A page also sends its origin.
 */
function refusal(req: IncomingMessage, { port, token }: Outside): number | undefined {
  const { host = "", origin, authorization = "" } = req.headers;
  if (![`${HOME}:${port}`, `localhost:${port}`].includes(host.toLowerCase())) return 403;
  if (origin !== undefined) return 403;
  if (req.url !== PATH) return 404;
  const wanted = digestOf(`Bearer ${Redacted.value(token)}`);
  // Digests are of one length, so the time tells nothing of the key.
  return timingSafeEqual(digestOf(authorization), wanted) ? undefined : 401;
}

const refuse = (res: ServerResponse, status: number) =>
  res.writeHead(status, { connection: "close" }).end();

/** The body of `req`, or undefined once it is longer than the limit. */
async function bodyOf(req: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const part = Buffer.from(chunk);
    length += part.length;
    if (length > BODY_MOST) return undefined;
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

const isTaken = (error: Error): boolean =>
  "code" in error && (error.code === "EADDRINUSE" || error.code === "EACCES");

/** Listens on `port` of this computer alone, or says that another program holds it. */
function listen(server: Server, port: number): Promise<"open" | "taken"> {
  return new Promise((resolve, reject) => {
    server.once("error", (error) => (isTaken(error) ? resolve("taken") : reject(error)));
    server.listen({ port, host: HOME, exclusive: true }, () => {
      server.removeAllListeners("error");
      resolve("open");
    });
  });
}

/** Serves the two outside tools to a caller of this computer that sends the key. */
export async function serveOutside(outside: Outside): Promise<OutsideServer | "taken"> {
  const { port, calls } = outside;
  const { handler, dispose } = HttpRouter.toWebHandler(
    McpServer.layerHttp({
      name: "applycalm",
      version: "0.0.1",
      path: PATH,
      protocols: [McpProtocol.v2025_06_18, McpProtocol.v2025_03_26],
      maxSessions: SESSIONS_MOST,
      registrations: outsideTools(calls),
    }),
    { disableLogger: true },
  );
  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const refused = refusal(req, outside);
    if (refused !== undefined) return void refuse(res, refused);
    const body = await bodyOf(req);
    if (body === undefined) return void refuse(res, 413);
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    return send(await handler(toRequest(req, body, abort.signal)), res);
  };
  const limits = { maxHeaderSize: 8192, headersTimeout: SENDS_MS, requestTimeout: SENDS_MS };
  const server = createServer(limits, (req, res) => {
    // Such as a caller that left halfway. Its connection is all there is to end.
    answer(req, res).catch(() => res.destroy());
  });
  if ((await listen(server, port)) === "taken") {
    await dispose();
    return "taken";
  }
  // A call the system could not take, such as with too many files open. The server goes on.
  server.on("error", calls.failed);
  let stopped: Promise<void> | undefined;
  const stop = async () => {
    const closed = new Promise<void>((done) => server.close(() => done()));
    server.closeAllConnections();
    await closed;
    await dispose();
  };
  return { url: `http://${HOME}:${port}${PATH}`, stop: () => (stopped ??= stop()) };
}
