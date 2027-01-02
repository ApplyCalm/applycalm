// A computer set to Turkish, where the system's own lower case of I has no dot.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { Schema } from "effect";

const parseWords = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ searched: Schema.String, dir: Schema.String })),
);

function printed() {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "turkish-words.ts")],
    { encoding: "utf8", env: { ...process.env, LC_ALL: "tr_TR.UTF-8" } },
  );
  assert.equal(status, 0, stderr);
  return parseWords(stdout);
}

let words: ReturnType<typeof printed> | undefined;
/**
 * What turkish-words.ts prints there: a role as a search reads it, and its application's folder. The
 * tests of one process share one start of it.
 */
export const wordsInTurkish = () => (words ??= printed());
