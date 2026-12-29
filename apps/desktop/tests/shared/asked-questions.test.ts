import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { AskedApplicationsSchema } from "../../src/shared/asked-questions.ts";

void test("more than a thousand applications can wait at once", () => {
  const waiting = Array.from({ length: 1001 }, (_none, at) => String(at + 1));
  assert.deepEqual(Schema.decodeUnknownSync(AskedApplicationsSchema)(waiting), waiting);
});
