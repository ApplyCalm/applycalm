// What the message box puts aside and takes back, by T3 Code's rules (useComposerStash.ts).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import type { BoxDraft } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedModel } from "../../../src/renderer/workspace/model-mention.ts";
import {
  emptied,
  putBlock,
  snippetOf,
  takeBlock,
  takenBack,
} from "../../../src/renderer/workspace/stash.ts";

const EMPTY: BoxDraft = {
  text: "",
  pictures: [],
  fields: [],
  interrupted: [],
  refused: undefined,
  unsent: false,
};
const field = (nth: number): PointedField => ({
  question: `Question ${nth}`,
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
});
const fields = (from: number, count: number) =>
  Array.from({ length: count }, (_, at) => field(from + at));
const entry = (text: string, held: readonly PointedField[] = []) => ({
  id: "0b0c6a52-5b1e-4d0e-9a51-2f0a3f1f7c11",
  at: "2026-12-24T10:00:00.000Z",
  text,
  fields: held,
});
const MODEL: AskedModel = {
  key: "claude:opus",
  source: { id: "claude", name: "Claude Code", kind: "cli" },
  label: "Opus",
  agent: { cli: "claude", model: "opus" },
};

void test("only words and fields can be put aside, and the reason says what is in the way", () => {
  assert.equal(putBlock(EMPTY, false), "empty");
  assert.equal(putBlock({ ...EMPTY, text: " \n" }, false), "empty");
  assert.equal(putBlock({ ...EMPTY, text: "Short." }, false), undefined);
  assert.equal(putBlock({ ...EMPTY, fields: fields(1, 1) }, false), undefined);
  const words = { ...EMPTY, text: "Short." };
  assert.equal(putBlock(words, true), "files");
  assert.equal(putBlock({ ...words, interrupted: [{ key: "a", name: "a.pdf" }] }, false), "files");
  assert.equal(putBlock({ ...words, held: true }, false), "sending");
  assert.equal(putBlock({ ...words, asks: MODEL }, false), "model");
});

void test("a box whose words go to another provider takes no message back", () => {
  assert.equal(takeBlock({ ...EMPTY, text: "Mine." }), undefined);
  assert.equal(takeBlock({ ...EMPTY, held: true }), "sending");
  assert.equal(takeBlock({ ...EMPTY, asks: MODEL }), "model");
});

void test("the box empties only of what was put aside", () => {
  const draft = { ...EMPTY, text: "Short.", fields: fields(1, 1) };
  assert.deepEqual(emptied(draft, draft), EMPTY);
  const since = { ...draft, text: "Short. And more." };
  assert.equal(emptied(since, draft), since);
});

void test("a message taken back comes after what the person wrote since, and joins its fields", () => {
  const box = { ...EMPTY, text: "Mine.", fields: fields(1, 1) };
  const back = takenBack(box, entry("Lead with the maps.", fields(1, 2)));
  assert.equal(back.box.text, "Mine.\n\nLead with the maps.");
  assert.deepEqual(back.box.fields, fields(1, 2));
  assert.equal(back.whole, true);
  assert.equal(takenBack(box, entry("", fields(2, 1))).box.text, "Mine.");
});

void test("a message whose fields do not all fit loses none that the box held, and is not whole", () => {
  const box = { ...EMPTY, fields: fields(1, FIELDS_MOST) };
  const back = takenBack(box, entry("One more.", fields(50, 1)));
  assert.deepEqual(back.box.fields, box.fields);
  assert.equal(back.whole, false);
});

void test("a row reads the person's own words on one line, cut at 90 letters", () => {
  assert.equal(
    snippetOf(entry("> The agent said this.\n\nIn March.\nOr April.")),
    "In March. Or April.",
  );
  assert.equal(snippetOf(entry("", fields(1, 2))), "Question 1, Question 2");
  const long = snippetOf(entry("👩‍💻".repeat(120)));
  assert.equal([...new Intl.Segmenter().segment(long)].length, 91);
  assert.ok(long.endsWith("…"));
});
