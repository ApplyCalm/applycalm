// A message that names a model with "@" goes to a helper, and stays in the box until one started.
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
  const { text, asks, unsent, sending = false, held = false } = boxes.get(key);
  return { text, asks, unsent, sending, held };
};
const EMPTY = { text: "", asks: undefined, unsent: false, sending: false, held: false };
const WRITTEN = { ...EMPTY, text: "Check the gaps", asks: MODEL };
/** The box `key` as the person leaves it when they press Ask. */
const written = (key: string) =>
  boxes.change(key, (now) => ({ ...now, text: WRITTEN.text, asks: MODEL }));

void test("the words stay held until the helper started, which gets them and whom the notice named", async () => {
  const sent: Omit<HelperAsk, "application">[] = [];
  const answer = Promise.withResolvers<HelperAsked>();
  written("7");
  const done = sendAsk("7", { text: "Check the gaps", model: MODEL }, (asked) => {
    sent.push(asked);
    return answer.promise;
  });
  assert.deepEqual(box("7"), { ...WRITTEN, sending: true, held: true });
  // A second press while the first is on its way asks no second helper.
  await sendAsk("7", { text: "Again", model: MODEL }, () => assert.fail("asked twice"));
  answer.resolve("asked");
  await done;
  assert.deepEqual(sent, [{ text: "Check the gaps", agent: MODEL.agent, to: "claude" }]);
  assert.deepEqual(box("7"), EMPTY);
});

void test("each refusal leaves the words and their model as they were, and says why", async () => {
  const whys = { limit: "helperLimit", noRun: "helperNoRun", changed: "helperChanged" } as const;
  for (const asked of ["limit", "noRun", "changed"] as const) {
    const key = `refused-${asked}`;
    written(key);
    await sendAsk(key, { text: WRITTEN.text, model: MODEL }, async () => asked);
    assert.deepEqual(box(key), { ...WRITTEN, unsent: whys[asked] });
  }
});

void test("words of the box that changed on the way stay in it, whatever came of the ask", async () => {
  for (const asked of ["asked", "limit"] as const) {
    const key = `changed-${asked}`;
    written(key);
    const done = sendAsk(key, { text: WRITTEN.text, model: MODEL }, async () => asked);
    boxes.change(key, (now) => ({ ...now, text: "Newer" }));
    await done;
    assert.equal(box(key).text, "Newer");
  }
});

void test("words that joined those on their way stay alone once they went", async () => {
  written("joined");
  const done = sendAsk("joined", { text: WRITTEN.text, model: MODEL }, async () => "asked");
  boxes.change("joined", (now) => ({ ...now, text: `${now.text}\n\nNewer` }));
  await done;
  assert.deepEqual(box("joined"), { ...EMPTY, text: "Newer" });
});

const failing = () => Promise.reject(new Error("disk"));

void test("an ask the app could not keep leaves the words and the model, and the failure rises", async () => {
  written("8");
  await assert.rejects(sendAsk("8", { text: WRITTEN.text, model: MODEL }, failing), /disk/u);
  assert.deepEqual(box("8"), { ...WRITTEN, unsent: true });
});

void test("a box that names a model and holds no words yet is kept for its application", () => {
  boxes.change("9", (now) => ({ ...now, asks: MODEL }));
  assert.equal(boxes.get("9").asks, MODEL);
});
