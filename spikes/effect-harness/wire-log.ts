import { appendFileSync } from "node:fs";

export function wireLog(file: string, direction: "out" | "in") {
  const decoder = new TextDecoder();
  const append = (text: string) =>
    appendFileSync(file, JSON.stringify({ t: Date.now(), direction, text }) + "\n");
  return {
    write(chunk: Uint8Array) {
      append(decoder.decode(chunk, { stream: true }));
    },
    end: () => {
      const tail = decoder.decode();
      if (tail) append(tail);
    },
  };
}
