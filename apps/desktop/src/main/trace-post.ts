// The one request that carries traces to the person's collector (ARCHITECTURE §9): a POST from
// Node's own HTTP stack, so no cookie or profile of the browser goes with it. Node follows no
// redirect, so nothing ever goes to another address than the one the person saved.
import { request as plainRequest } from "node:http";
import { request as secureRequest } from "node:https";
import type { CollectorAnswer } from "../shared/traces.ts";

/** Sends `body` to `address`, and gives what came back. It never fails. */
export function postTraces(
  address: string,
  body: string,
  { answerMs, stop }: { readonly answerMs: number; readonly stop?: AbortSignal },
): Promise<CollectorAnswer> {
  const url = new URL(address);
  const send = url.protocol === "https:" ? secureRequest : plainRequest;
  const late = AbortSignal.timeout(answerMs);
  const began = performance.now();
  return new Promise((resolve) => {
    const request = send(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
        agent: false,
        signal: stop === undefined ? late : AbortSignal.any([late, stop]),
      },
      ({ statusCode: status = 0 }) => {
        const ms = Math.max(1, Math.round(performance.now() - began));
        const taken = status >= 200 && status < 300;
        resolve(taken ? { kind: "connected", ms } : { kind: "rejected", status });
        // What a collector says beside its status is not read.
        request.destroy();
      },
    );
    const none = () => resolve({ kind: late.aborted ? "timedOut" : "unreachable" });
    request.on("error", none);
    request.on("close", none);
    request.end(body);
  });
}

// T3 Code's time for its Test.
const TEST_MS = 5000;

/** Asks `address` whether it takes traces, with one that has nothing in it, as T3 Code's Test. */
export const testCollector = (address: string, answerMs = TEST_MS): Promise<CollectorAnswer> =>
  postTraces(address, JSON.stringify({ resourceSpans: [] }), { answerMs });
