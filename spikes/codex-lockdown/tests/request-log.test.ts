import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { readBody, summarize } from "../request-log.ts";

function receive(parts: readonly (Buffer | string)[]) {
  const stream = Readable.from(parts);
  return new Promise<{ text: string; bytes: number }>((resolve, reject) => {
    stream.once("error", reject);
    readBody(stream, (text, bytes) => resolve({ text, bytes }));
  });
}

void test("a character split between reads survives in the recorded body", async () => {
  const text = ' { "input" : ["café", "مكتب", "雪", "🌱"] }\n';
  const input = Buffer.from(text);
  for (let cut = 1; cut < input.length; cut += 1) {
    const record = await receive([input.subarray(0, cut), input.subarray(cut)]);
    assert.equal(record.text, text);
    assert.equal(record.bytes, input.length);
  }
});

void test("a decoded stream counts UTF-8 bytes and keeps its text", async () => {
  const text = "café مكتب";
  assert.deepEqual(await receive([text]), { text, bytes: Buffer.byteLength(text) });
});

void test("a partial final character counts only the bytes received", async () => {
  const record = await receive([Buffer.from([0xe2, 0x82])]);
  assert.deepEqual(record, { text: "\uFFFD", bytes: 2 });
});

void test("the report counts the original bytes of the first main request", async () => {
  const input = Buffer.from('  { "role" : "café" }\n');
  const { bytes } = await receive([input]);
  const { prompt } = summarize([
    { main: false, body: "APPLYCALM_PROMPT", bytes: 18 },
    { main: true, body: { role: "café" }, bytes },
    { main: true, body: "You are Codex", bytes: 15 },
  ]);
  assert.deepEqual(prompt, {
    applycalmPromptSent: true,
    codexPromptSent: true,
    bytes: input.length,
  });
});

void test("the report distinguishes an absent main request from an empty body", async () => {
  const other = { main: false, body: {}, bytes: 2 };
  assert.equal(summarize([other]).prompt.bytes, null);
  const { bytes } = await receive([]);
  assert.equal(summarize([other, { main: true, body: {}, bytes }]).prompt.bytes, 0);
});
