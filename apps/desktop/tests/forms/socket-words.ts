// What the made-up pages say over a socket, which shows as no request of theirs (steps.e2e.ts).
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import type { Duplex } from "node:stream";

// What a server adds to a page's key to answer it (RFC 6455).
const ANSWERS_WITH = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** The text of `frame`, one short message of a page, which a page masks with four bytes. */
function wordsOf(frame: Buffer): string {
  const [, length = 0] = frame;
  const mask = frame.subarray(2, 6);
  const words = frame.subarray(6, 6 + (length & 127));
  return Buffer.from(words.map((byte, at) => byte ^ (mask[at % 4] ?? 0))).toString("utf8");
}

/** Opens each socket a page asks `server` for at /talks or under it, and gives the first message of each. */
export function socketWords(server: Server): readonly string[] {
  const said: string[] = [];
  const open = new Set<Duplex>();
  server.on("upgrade", (request, socket) => {
    const key = request.headers["sec-websocket-key"];
    // A site that knows no such socket says so and hangs up.
    if (request.url === "/no-talks") {
      socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    if (!/^\/talks\b/.test(request.url ?? "") || key === undefined) {
      socket.destroy();
      return;
    }
    open.add(socket);
    socket.once("close", () => open.delete(socket));
    const accept = createHash("sha1").update(`${key}${ANSWERS_WITH}`).digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    let frame = Buffer.alloc(0);
    const hear = (part: Buffer) => {
      frame = Buffer.concat([frame, part]);
      // A message may come in parts: two bytes with its length, the mask's four, and the words.
      const [, length = 0] = frame;
      if (frame.length < 6 + (length & 127)) return;
      socket.off("data", hear);
      said.push(wordsOf(frame));
      // Told, so that a page can wait until its words came.
      const answer = Buffer.from("heard");
      socket.write(Buffer.from([0x81, answer.length, ...answer]));
    };
    socket.on("data", hear);
  });
  // A server that closes counts no socket among its connections.
  const close = server.close.bind(server);
  server.close = (done) => {
    for (const socket of open) socket.destroy();
    return close(done);
  };
  return said;
}
