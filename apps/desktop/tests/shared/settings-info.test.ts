import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted, Schema } from "effect";
import { API_KEY_MOST, CodexKeySignInSchema } from "../../src/shared/settings-info.ts";

// Made up, and in no shape an OpenAI key has, so no secret scanner takes it for one.
const MADE_UP_KEY = "made-up-key-0001";
const read = Schema.decodeUnknownSync(CodexKeySignInSchema);

/** The words a refusal of `raw` gives, which the page gets back and the log may keep. */
function refusalOf(raw: unknown): string {
  try {
    read(raw);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("The key was taken");
}

void test("a key the page sends is refused blank or too long, in words that never quote it", () => {
  const long = "k".repeat(API_KEY_MOST - MADE_UP_KEY.length + 1);
  const refused = ["", " \n ", `${MADE_UP_KEY}${long}`, [MADE_UP_KEY]].map((apiKey) =>
    refusalOf({ account: null, defaultId: "sample", apiKey }),
  );
  assert.equal(refused.length, 4);
  assert.deepEqual(
    refused.filter((words) => words.includes(MADE_UP_KEY)),
    [],
  );
  assert.equal(refusalOf(MADE_UP_KEY).includes(MADE_UP_KEY), false);
  assert.equal(refusalOf({ apiKey: MADE_UP_KEY }).includes(MADE_UP_KEY), false);
});

void test("a key is taken trimmed, as T3 Code's, at its longest", () => {
  assert.equal(
    Redacted.value(
      read({ account: null, defaultId: "sample", apiKey: ` ${MADE_UP_KEY}\n` }).apiKey,
    ),
    MADE_UP_KEY,
  );
  const longest = `${MADE_UP_KEY}${"k".repeat(API_KEY_MOST - MADE_UP_KEY.length)}`;
  assert.equal(
    Redacted.value(read({ account: null, defaultId: "sample", apiKey: longest }).apiKey),
    longest,
  );
});

void test("a key taken prints as hidden, so no answer, log or error shows it", () => {
  const taken = read({ account: null, defaultId: "sample", apiKey: MADE_UP_KEY });
  assert.equal(JSON.stringify(taken).includes(MADE_UP_KEY), false);
  assert.equal(Redacted.isRedacted(taken.apiKey), true);
});
