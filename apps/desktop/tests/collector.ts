// A collector on this computer that keeps what ApplyCalm sends it, and answers as a test says.
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";

export interface Received {
  readonly method: string | undefined;
  readonly path: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

interface Wait {
  readonly look: () => void;
  readonly closed: () => void;
}

export const accepts = (response: ServerResponse) => {
  response.writeHead(200, { "content-type": "application/json" }).end("{}");
};

export async function startCollector(answer: (response: ServerResponse) => void = accepts) {
  const received: Received[] = [];
  const waiting = new Set<Wait>();
  let closed = false;
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const { method, url: path, headers } = request;
      received.push({ method, path, headers, body: Buffer.concat(parts).toString("utf8") });
      answer(response);
      for (const wait of waiting) wait.look();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The collector has no port.");
  return {
    address: `http://127.0.0.1:${at.port}/v1/traces`,
    received,
    /**
     * Waits until `enough` holds of what it got. It fails once the collector closes or `signal`,
     * the test's own, calls it off, so a test that ran out of time still closes its app.
     */
    until: (enough: (received: readonly Received[]) => boolean, signal?: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        const end = (settle: () => void) => {
          waiting.delete(wait);
          signal?.removeEventListener("abort", calledOff);
          settle();
        };
        const calledOff = () => end(() => reject(new Error("The wait was called off.")));
        const wait: Wait = {
          look: () => {
            if (enough(received)) end(resolve);
          },
          closed: () => end(() => reject(new Error("The collector closed."))),
        };
        if (closed) return wait.closed();
        if (signal?.aborted === true) return calledOff();
        waiting.add(wait);
        signal?.addEventListener("abort", calledOff);
        wait.look();
      }),
    close: () =>
      new Promise<void>((resolve) => {
        closed = true;
        for (const wait of waiting) wait.closed();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
