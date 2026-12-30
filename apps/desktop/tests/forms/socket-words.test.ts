import assert from "node:assert/strict";
import { IncomingMessage, Server } from "node:http";
import { Socket } from "node:net";
import { duplexPair } from "node:stream";
import { test } from "node:test";
import { socketWords } from "./socket-words.ts";

const WORDS = "Hello, orchard";
// One text message as a page sends it: its length and its words, masked with four bytes.
const MASK = [7, 21, 90, 3];
const FRAME = Buffer.from([
  0x81,
  0x80 | WORDS.length,
  ...MASK,
  ...Buffer.from(WORDS).map((byte, at) => byte ^ (MASK[at % 4] ?? 0)),
]);

void test("a message that comes in two parts is heard once, whole", async () => {
  for (let cut = 1; cut < FRAME.length; cut += 1) {
    const server = new Server();
    const said = socketWords(server);
    const asks = Object.assign(new IncomingMessage(new Socket()), {
      url: "/talks",
      headers: { "sec-websocket-key": "made-up" },
    });
    const [page, site] = duplexPair();
    const answers: Buffer[] = [];
    page.on("data", (part: Buffer) => answers.push(part));
    server.emit("upgrade", asks, site);
    for (const part of [FRAME.subarray(0, cut), FRAME.subarray(cut)])
      await new Promise((resolve) => page.write(part, resolve));
    await new Promise((resolve) => page.end(resolve));
    assert.deepEqual(said, [WORDS], `cut at ${String(cut)}`);
    assert.equal(Buffer.concat(answers).toString("latin1").split("heard").length, 2);
  }
});
