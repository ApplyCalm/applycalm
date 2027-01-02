// What a press on the waiting line answers (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneAsker, THE_PAGE } from "../../src/main/asker.ts";
import { startTold } from "../../src/main/line-calls.ts";

void test("a phone hears of its Start now whether it did anything", () => {
  const did = ["started", "first", "noRoom", "signedOut"] as const;
  assert.deepEqual(
    did.map((one) =>
      startTold(
        one,
        phoneAsker(() => true, 9),
      ),
    ),
    [true, true, false, false],
  );
  assert.deepEqual(
    did.map((one) => startTold(one, THE_PAGE)),
    did,
  );
});
