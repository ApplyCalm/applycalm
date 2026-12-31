import { expect, test } from "bun:test";
import { Readable } from "node:stream";
import { readBody, summarize } from "../request-log.ts";

function receive(parts: readonly Buffer[]) {
  const stream = Readable.from(parts);
  return new Promise<{ text: string; bytes: number }>((resolve, reject) => {
    stream.once("error", reject);
    readBody(stream, (text, bytes) => resolve({ text, bytes }));
  });
}

test("a character split between reads survives in the recorded body", async () => {
  const text = ' { "input" : ["café", "مكتب", "雪", "🌱"] }\n';
  const input = Buffer.from(text);
  for (let cut = 1; cut < input.length; cut += 1) {
    const record = await receive([input.subarray(0, cut), input.subarray(cut)]);
    expect(record.text).toBe(text);
    expect(record.bytes).toBe(input.length);
  }
});

test("a partial final character counts only the bytes received", async () => {
  const record = await receive([Buffer.from([0xe2, 0x82])]);
  expect(record).toEqual({ text: "\uFFFD", bytes: 2 });
});

test("the report counts the original bytes of the first main request", async () => {
  const input = Buffer.from('  { "role" : "café" }\n');
  const { bytes } = await receive([input]);
  const { prompt } = summarize([
    { main: false, body: "APPLYCALM_PROMPT", bytes: 18 },
    { main: true, body: { role: "café" }, bytes },
    { main: true, body: "You are Codex", bytes: 15 },
  ]);
  expect(prompt).toEqual({ applycalmPromptSent: true, codexPromptSent: true, bytes: input.length });
});

test("the report distinguishes an absent main request from an empty body", async () => {
  const other = { main: false, body: {}, bytes: 2 };
  expect(summarize([other]).prompt.bytes).toBeNull();
  const { bytes } = await receive([]);
  expect(summarize([other, { main: true, body: {}, bytes }]).prompt.bytes).toBe(0);
});
