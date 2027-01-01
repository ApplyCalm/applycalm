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

/** The code of the close frame in `frame`, which a caller masks. */
function closeCode(frame: Buffer): number | undefined {
  if (frame[0] !== CLOSE || frame.length < 8) return undefined;
  const mask = frame.subarray(2, 6);
  return frame.subarray(6, 8).reduce((code, byte, at) => code * 256 + (byte ^ (mask[at] ?? 0)), 0);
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
    socket.on("data", (frame: Buffer) => {
      if (frame[0] === CLOSE) resolve(closeCode(frame));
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
