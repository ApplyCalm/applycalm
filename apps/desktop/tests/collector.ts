// A collector on this computer that keeps what ApplyCalm sends it, and answers as a test says.
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";

export interface Received {
  readonly method: string | undefined;
  readonly path: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

export const accepts = (response: ServerResponse) => {
  response.writeHead(200, { "content-type": "application/json" }).end("{}");
};

export async function startCollector(answer: (response: ServerResponse) => void = accepts) {
  const received: Received[] = [];
  const waiting = new Set<() => void>();
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const { method, url: path, headers } = request;
      received.push({ method, path, headers, body: Buffer.concat(parts).toString("utf8") });
      answer(response);
      for (const look of waiting) look();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The collector has no port.");
  return {
    address: `http://127.0.0.1:${at.port}/v1/traces`,
    received,
    /** Waits until `enough` holds of what it got. The test's own time limit ends a wait for ever. */
    until: (enough: (received: readonly Received[]) => boolean) =>
      new Promise<void>((resolve) => {
        const look = () => {
          if (!enough(received)) return;
          waiting.delete(look);
          resolve();
        };
        waiting.add(look);
        look();
      }),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
