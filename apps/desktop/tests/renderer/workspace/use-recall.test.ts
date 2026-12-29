// When Up in the message box brings back no message, as its words would go with something else.
import assert from "node:assert/strict";
import { test } from "node:test";
import { boxes, whileRead } from "../../../src/renderer/workspace/box-draft.ts";
import { holdsMore } from "../../../src/renderer/workspace/use-recall.ts";

void test("a file on its way into the box counts from its first moment, also while it waits its turn", async () => {
  const file = Promise.withResolvers<undefined>();
  const read = (key: string) => whileRead(key, () => file.promise);
  const all = ["first", "second", "third"];
  const running = all.map(read);
  // Two boxes read at once, so the third one's file waits.
  for (const key of all) assert.equal(holdsMore(key, boxes.get(key)), true, key);
  assert.equal(holdsMore("other", boxes.get("other")), false);
  file.resolve(undefined);
  await Promise.all(running);
  for (const key of all) assert.equal(holdsMore(key, boxes.get(key)), false, key);
});
