// A message that names a model with "@" goes to a helper, and comes back whole when none started.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { HelperAsk, HelperAsked } from "../../../src/shared/helper-calls.ts";
import { sendAsk } from "../../../src/renderer/workspace/ask-send.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedModel } from "../../../src/renderer/workspace/model-mention.ts";

const MODEL: AskedModel = {
  key: "claude:claude/opus",
  source: { id: "claude", name: "Claude Code", kind: "cli" },
  label: "Opus 4.6",
  agent: { cli: "claude", model: "claude/opus" },
};
const box = (key: string) => {
  const { text, asks, unsent, sending = false } = boxes.get(key);
  return { text, asks, unsent, sending };
};
const EMPTY = { text: "", asks: undefined, unsent: false, sending: false };

void test("the box empties at once, and the helper gets the words and whom the notice named", async () => {
  const sent: Omit<HelperAsk, "application">[] = [];
  const answer = Promise.withResolvers<HelperAsked>();
  boxes.change("7", (now) => ({ ...now, text: "Check the gaps", asks: MODEL }));
  const done = sendAsk("7", { text: "Check the gaps", model: MODEL }, (asked) => {
    sent.push(asked);
    return answer.promise;
  });
  assert.deepEqual(box("7"), { ...EMPTY, sending: true });
  // A second press while the first is on its way asks no second helper.
  await sendAsk("7", { text: "Again", model: MODEL }, () => assert.fail("asked twice"));
  answer.resolve("asked");
  await done;
  assert.deepEqual(sent, [{ text: "Check the gaps", agent: MODEL.agent, to: "claude" }]);
  assert.deepEqual(box("7"), EMPTY);
});

void test("each refusal gives back the words after what was written since, with the model and why", async () => {
  const whys = { limit: "helperLimit", noRun: "helperNoRun", changed: "helperChanged" } as const;
  for (const asked of ["limit", "noRun", "changed"] as const) {
    const key = `refused-${asked}`;
    boxes.change(key, (now) => ({ ...now, text: "Check the gaps", asks: MODEL }));
    const done = sendAsk(key, { text: "Check the gaps", model: MODEL }, async () => asked);
    boxes.change(key, (now) => ({ ...now, text: "Newer" }));
    await done;
    assert.deepEqual(box(key), {
      text: "Newer\n\nCheck the gaps",
      asks: MODEL,
      unsent: whys[asked],
      sending: false,
    });
  }
});

void test("words that come back stand under their own model, whichever was picked since", async () => {
  const other: AskedModel = { ...MODEL, key: "claude:claude/haiku", label: "Haiku 4.5" };
  boxes.change("10", (now) => ({ ...now, text: "Check the gaps", asks: MODEL }));
  const done = sendAsk("10", { text: "Check the gaps", model: MODEL }, async () => "limit");
  boxes.change("10", (now) => ({ ...now, asks: other }));
  await done;
  assert.deepEqual(box("10"), {
    text: "Check the gaps",
    asks: MODEL,
    unsent: "helperLimit",
    sending: false,
  });
});

void test("an ask the app could not keep gives the words and the model back, and the failure rises", async () => {
  boxes.change("8", (now) => ({ ...now, text: "Check the gaps", asks: MODEL }));
  await assert.rejects(
    sendAsk("8", { text: "Check the gaps", model: MODEL }, () => Promise.reject(new Error("disk"))),
    /disk/u,
  );
  assert.deepEqual(box("8"), {
    text: "Check the gaps",
    asks: MODEL,
    unsent: true,
    sending: false,
  });
});

void test("a box that names a model and holds no words yet is kept for its application", () => {
  boxes.change("9", (now) => ({ ...now, asks: MODEL }));
  assert.equal(boxes.get("9").asks, MODEL);
});
