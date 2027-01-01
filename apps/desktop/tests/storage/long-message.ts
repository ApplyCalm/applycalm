// A program at an address of the other computer, which begins a message longer than any of the
// connection and never ends it.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { Duplex } from "node:stream";
import { after } from "node:test";

const CLOSE = 0x88;
/** A binary message of 65,536 bytes. */
const TOO_LONG = Buffer.from([0x82, 127, 0, 0, 0, 0, 0, 1, 0, 0]);

const accepts = (key: string | undefined) =>
  createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");

/** The code of the close frame in `heard`, which a caller masks. Other frames can come before it, of
 * up to 65,535 bytes each. */
function closeCode(heard: Buffer): number | undefined {
  for (let at = 0; at + 2 <= heard.length;) {
    const short = (heard[at + 1] ?? 0) & 0x7f;
    const isLong = short === 126;
    if (isLong && at + 4 > heard.length) return undefined;
    const mask = at + (isLong ? 4 : 2);
    const length = isLong ? heard.readUInt16BE(at + 2) : short;
    const end = mask + 4 + length;
    if (end > heard.length) return undefined;
    const byte = (place: number) => (heard[mask + 4 + place] ?? 0) ^ (heard[mask + place] ?? 0);
    if (heard[at] === CLOSE) return byte(0) * 256 + byte(1);
    at = end;
  }
  return undefined;
}

/** It closes once the tests of the file are over. */
export async function longMessage() {
  const { promise: closed, resolve } = Promise.withResolvers<number | undefined>();
  const sockets: Duplex[] = [];
  const server = createServer();
  server.on("upgrade", ({ headers }, socket: Duplex) => {
    sockets.push(socket);
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accepts(headers["sec-websocket-key"])}\r\n\r\n`,
    );
    socket.write(TOO_LONG);
    let heard = Buffer.alloc(0);
    socket.on("data", (bytes: Buffer) => {
      heard = Buffer.concat([heard, bytes]);
      const code = closeCode(heard);
      if (code !== undefined) resolve(code);
    });
  });
  await new Promise<void>((listens) => server.listen(0, "127.0.0.1", listens));
  const address = server.address();
  assert(address !== null && typeof address === "object");
  after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  return { closed, port: address.port };
}
