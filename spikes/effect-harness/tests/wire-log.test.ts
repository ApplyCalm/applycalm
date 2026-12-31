import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import { wireLog } from "../wire-log.ts";

const record = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      t: Schema.Number,
      direction: Schema.Literals(["in", "out"]),
      text: Schema.String,
    }),
  ),
);

function logged(file: string, direction: "in" | "out") {
  return readFileSync(file, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => record(line))
    .filter((line) => line.direction === direction)
    .map((line) => line.text)
    .join("");
}

await test("split characters stay with their direction and connection", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-wire-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const a = join(folder, "a.jsonl");
  const b = join(folder, "b.jsonl");
  const incoming = wireLog(a, "in");
  const outgoing = wireLog(a, "out");
  const another = wireLog(b, "in");
  const arabic = Buffer.from("بيت");
  const cafe = Buffer.from("café");
  const letter = Buffer.from("📩");
  incoming.write(arabic.subarray(0, 1));
  outgoing.write(cafe.subarray(0, 4));
  another.write(letter.subarray(0, 2));
  incoming.write(arabic.subarray(1));
  another.write(letter.subarray(2));
  outgoing.write(cafe.subarray(4));
  outgoing.end();
  incoming.end();
  another.end();
  assert.equal(logged(a, "in"), "بيت");
  assert.equal(logged(a, "out"), "café");
  assert.equal(logged(b, "in"), "📩");
});

await test("an unfinished character appears once, when the stream ends", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-wire-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, "log.jsonl");
  const incoming = wireLog(file, "in");
  incoming.write(Buffer.from("end€").subarray(0, -1));
  assert.equal(logged(file, "in"), "end");
  incoming.end();
  assert.equal(logged(file, "in"), "end�");
});
