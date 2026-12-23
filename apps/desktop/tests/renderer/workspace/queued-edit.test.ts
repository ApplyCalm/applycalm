// The change of a queued message is a draft of its own, as T3 Code's (ChatView.tsx): what the
// person had written stays theirs, and a change the agent did not wait for comes back to them.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { boxes, setSending } from "../../../src/renderer/workspace/box-draft.ts";
import {
  cancelEdit,
  editBox,
  editGone,
  edits,
  saveEdit,
  startEdit,
} from "../../../src/renderer/workspace/queued-edit.ts";

const APPLICATION = "7";
const QUEUED = {
  message: 3,
  sentAt: "2026-12-03T11:19:05.000Z",
  text: "Use the shorter CV.",
};
const CHANGED = "Use the longer CV.";
const box = () => boxes.get(APPLICATION);
const editing = () => boxes.get(editBox(APPLICATION));
const write = (text: string) => boxes.change(editBox(APPLICATION), (now) => ({ ...now, text }));

beforeEach(() => {
  cancelEdit(APPLICATION);
  boxes.change(APPLICATION, (now) => ({ ...now, text: "", unsent: false, sending: false }));
});

void test("an edit holds the message's words and leaves what the person was writing alone", () => {
  boxes.change(APPLICATION, (now) => ({ ...now, text: "Half a thought" }));
  startEdit(APPLICATION, QUEUED);
  assert.deepEqual(edits.get(APPLICATION), QUEUED);
  assert.equal(editing().text, QUEUED.text);
  assert.equal(box().text, "Half a thought");
  cancelEdit(APPLICATION);
  assert.equal(edits.get(APPLICATION), undefined);
  assert.equal(editing().text, "");
  assert.equal(box().text, "Half a thought");
});

void test("a change the queue took ends the edit", async () => {
  startEdit(APPLICATION, QUEUED);
  const asked: unknown[] = [];
  await saveEdit(APPLICATION, CHANGED, async (edit) => {
    asked.push(edit);
    return true;
  });
  const { message, sentAt } = QUEUED;
  assert.deepEqual(asked, [{ application: APPLICATION, message, sentAt, text: CHANGED }]);
  assert.equal(edits.get(APPLICATION), undefined);
  assert.equal(box().text, "");
});

void test("a change that comes after the agent read the message joins what the person was writing", async () => {
  boxes.change(APPLICATION, (now) => ({ ...now, text: "Half a thought" }));
  startEdit(APPLICATION, QUEUED);
  await saveEdit(APPLICATION, CHANGED, async () => false);
  assert.equal(edits.get(APPLICATION), undefined);
  assert.equal(box().text, `Half a thought\n\n${CHANGED}`);
  assert.equal(box().unsent, "alreadyRead");
});

void test("a change that could not be saved keeps the edit open", async () => {
  startEdit(APPLICATION, QUEUED);
  const failed = saveEdit(APPLICATION, CHANGED, () => Promise.reject(new Error("no disk")));
  await assert.rejects(failed, /no disk/u);
  assert.deepEqual(edits.get(APPLICATION), QUEUED);
  assert.equal(box().text, "");
});

void test("the same words again ask for nothing", async () => {
  startEdit(APPLICATION, QUEUED);
  await saveEdit(APPLICATION, QUEUED.text, () => assert.fail("nothing to save"));
  assert.equal(edits.get(APPLICATION), undefined);
});

void test("a message read while it is edited hands a change back, and an untouched one goes quietly", () => {
  startEdit(APPLICATION, QUEUED);
  editGone(APPLICATION, [QUEUED]);
  assert.deepEqual(edits.get(APPLICATION), QUEUED);
  // The number alone is no proof: the store gives a removed message's number again.
  editGone(APPLICATION, [{ message: 3, sentAt: "2026-12-03T11:25:00.000Z" }]);
  assert.equal(edits.get(APPLICATION), undefined);
  assert.equal(box().text, "");
  assert.equal(box().unsent, false);
  startEdit(APPLICATION, QUEUED);
  write(CHANGED);
  editGone(APPLICATION, []);
  assert.equal(edits.get(APPLICATION), undefined);
  assert.equal(box().text, CHANGED);
  assert.equal(box().unsent, "alreadyRead");
});

void test("a change on its way waits for its own answer before the edit is let go", () => {
  startEdit(APPLICATION, QUEUED);
  setSending(editBox(APPLICATION), true);
  editGone(APPLICATION, []);
  assert.deepEqual(edits.get(APPLICATION), QUEUED);
  setSending(editBox(APPLICATION), false);
});

void test("a second edit keeps the words of the first, and an untouched one gives its place", () => {
  const other = { message: 4, sentAt: "2026-12-03T11:19:09.000Z", text: "And in Lisbon." };
  startEdit(APPLICATION, QUEUED);
  startEdit(APPLICATION, other);
  assert.deepEqual(edits.get(APPLICATION), other);
  write("And in Porto.");
  startEdit(APPLICATION, QUEUED);
  assert.deepEqual(edits.get(APPLICATION), other);
  assert.equal(editing().text, "And in Porto.");
});
