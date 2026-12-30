// What the person wrote and has not sent is kept in the page for each application, so a switch to
// another application and back finds it, as T3 Code's draft store keeps each thread's draft.
import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetDrawn, keptStore } from "../../../src/renderer/workspace/kept.ts";

const EMPTY = { text: "" };
const store = () => keptStore(EMPTY, (draft) => draft.text === "");

void test("a change made after its box left lands, and the box that opens next reads it", () => {
  const drafts = store();
  let heard = 0;
  const leave = drafts.subscribe(() => {
    heard += 1;
  });
  leave();
  drafts.change("1", (now) => ({ text: `${now.text}Keep the note short.` }));
  assert.equal(heard, 0);
  assert.deepEqual(drafts.get("1"), { text: "Keep the note short." });
});

void test("each box that reads the store hears a change, and reads the same value until the next", () => {
  const drafts = store();
  const heard: string[] = [];
  drafts.subscribe(() => heard.push("first"));
  drafts.subscribe(() => heard.push("second"));
  drafts.change("1", () => ({ text: "Lead with the map work." }));
  assert.deepEqual(heard, ["first", "second"]);
  assert.equal(drafts.get("1"), drafts.get("1"));
});

void test("a draft emptied again is let go, and reads as the empty draft", () => {
  const drafts = store();
  drafts.change("1", () => ({ text: "Lead with the map work." }));
  drafts.change("1", () => ({ text: "" }));
  assert.equal(drafts.get("1"), EMPTY);
});

void test("a drawing that is gone leaves no draft in any store, and an application's stay", () => {
  const [drafts, answers] = [store(), store()];
  for (const key of ["drawn:a", "drawn:ab", "new", "7"])
    drafts.change(key, () => ({ text: "Keep the note short." }));
  answers.change("drawn:a/question/2", () => ({ text: "Four weeks." }));
  forgetDrawn("drawn:a");
  assert.equal(drafts.get("drawn:a"), EMPTY);
  assert.equal(answers.get("drawn:a/question/2"), EMPTY);
  for (const key of ["drawn:ab", "new", "7"])
    assert.equal(drafts.get(key).text, "Keep the note short.", key);
});
