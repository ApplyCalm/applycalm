// ApplyCalm's own server for the end-to-end tests: the stand-in of its contract on a port of this
// computer, and what a phone does there to be told things while its app is closed.
import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import { Redacted } from "effect";
import { askServer } from "@applycalm/server-contract/client";
import { Effect } from "effect";
import { StandInServer } from "../../../../packages/server-contract/tests/stand-in.ts";
import type { standsAs } from "../lock-screen-handed.ts";

async function asRequest(message: IncomingMessage, origin: string): Promise<Request> {
  const parts: Buffer[] = [];
  for await (const part of message) parts.push(Buffer.from(part));
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers))
    if (typeof value === "string") headers.set(name, value);
  const { method = "GET", url = "/" } = message;
  const body = parts.length === 0 ? null : Buffer.concat(parts);
  return new Request(`${origin}${url}`, { method, headers, body });
}

export async function startServer() {
  const server = new StandInServer();
  const http = createServer((message, response) => {
    void (async () => {
      const answer = await server.answer(await asRequest(message, address));
      response.writeHead(answer.status, Object.fromEntries(answer.headers));
      response.end(Buffer.from(await answer.arrayBuffer()));
    })();
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const bound = http.address();
  if (bound === null || typeof bound === "string") throw new Error("The server has no port");
  const address = `http://127.0.0.1:${bound.port}`;
  const close = async () => {
    if (!http.listening) return;
    http.close();
    http.closeAllConnections();
    await once(http, "close");
  };
  return { server, address, close };
}

/** Registers a phone at `address` with a key for its computer, as the phone app does. `lockScreen` is
 * the status that stands there. */
export async function registers(
  address: string,
  lockScreen: ReturnType<typeof standsAs> | null = null,
) {
  const at = { address, version: "0.0.1", fetch: globalThis.fetch };
  const { id, key } = await Effect.runPromise(
    askServer(at, undefined, ({ registering }) => registering.register()),
  );
  const computer = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const payload = {
    change: 1,
    system: "ios",
    sandbox: true,
    notices: "ab".repeat(32),
    lockScreen,
    computers: [Redacted.make(computer)],
  } as const;
  await Effect.runPromise(askServer(at, key, ({ phone }) => phone.setPhone({ payload })));
  return { phone: id, key: computer };
}
