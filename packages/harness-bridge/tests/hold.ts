import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { closeSync, openSync, writeSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { join } from "node:path";

// A child waiting on the pipe gets EOF even if the test process exits without cleaning up.
export function holdOpen(folder: string) {
  const file = join(folder, "hold");
  execFileSync("mkfifo", [file]);
  const writer = openSync(file, "r+");
  return {
    reply: () => writeSync(writer, "reply\n"),
    close: () => closeSync(writer),
  };
}

// Pi's helper must also work on Windows, where the shell tests' FIFO is unavailable.
export async function holdPipes() {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => sockets.add(socket));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  return {
    port: String(address.port),
    close() {
      server.close();
      for (const socket of sockets) socket.end();
    },
  };
}
