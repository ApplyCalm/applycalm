import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

export function readBody(request: Readable, receive: (text: string, bytes: number) => void) {
  const decoder = new StringDecoder("utf8");
  let raw = "";
  let bytes = 0;
  request.on("data", (chunk: Buffer | string) => {
    bytes += Buffer.byteLength(chunk);
    raw += decoder.write(chunk);
  });
  request.on("end", () => receive(raw + decoder.end(), bytes));
}

export function summarize<T extends { main: boolean; body: unknown; bytes: number }>(
  requests: readonly T[],
) {
  const main = requests.filter((r) => r.main);
  const everything = JSON.stringify(requests.map((r) => r.body));
  const prompt = {
    applycalmPromptSent: everything.includes("APPLYCALM_PROMPT"),
    codexPromptSent: everything.includes("You are Codex"),
    bytes: main[0]?.bytes ?? null,
  };
  return { main, everything, prompt };
}
