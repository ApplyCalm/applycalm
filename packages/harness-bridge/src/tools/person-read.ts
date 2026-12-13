// The worker thread person-reader.ts starts, which reads each question so the app's own thread is
// free meanwhile. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { parentPort } from "node:worker_threads";
import { Schema } from "effect";
import { askVerdict, forAgent } from "./person-only.ts";
import { ReadRequest } from "./person-reader.ts";

if (parentPort === null) throw new Error("person-read.ts runs only as a worker thread");
const port = parentPort;
const decodeRequest = Schema.decodeUnknownSync(ReadRequest);

port.on("message", (message: unknown) => {
  const request = decodeRequest(message);
  if (request.kind === "ask") {
    const { refusal, yesNo } = askVerdict(request.ask);
    port.postMessage({ id: request.id, kind: "ask", refusal: refusal ?? null, yesNo });
    return;
  }
  const handed = forAgent(request.saved.map((question) => ({ question })));
  port.postMessage({
    id: request.id,
    kind: "saved",
    handed: handed.map(({ question }) => question),
  });
});
