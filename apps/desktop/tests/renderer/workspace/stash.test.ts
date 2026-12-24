// What the message box puts aside and takes back, by T3 Code's rules (useComposerStash.ts).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import { type Mention, MENTIONS_MOST } from "@applycalm/core/mentions";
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
  mentions: [],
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
  // A message that fails comes back with its fields first, which could leave no room for others.
  assert.equal(takeBlock({ ...EMPTY, sending: true }), "sending");
  assert.equal(takeBlock({ ...EMPTY, asks: MODEL }), "model");
});

void test("the box empties only of what was put aside", () => {
  const draft = { ...EMPTY, text: "Short.", fields: fields(1, 1) };
  assert.deepEqual(emptied(draft, draft), EMPTY);
  // The words that were not sent left the box, and the line over it goes with them.
  assert.deepEqual(emptied({ ...draft, unsent: true }, draft), EMPTY);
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
    snippetOf(entry("> The agent said this.\n\nIn March.\nOr April."), "City"),
    "In March. Or April.",
  );
  // One with no words of its own reads as its fields' chips do, where a field may have no name.
  assert.equal(
    snippetOf(entry(" ", fields(1, 2)), "City, a field with no name"),
    "City, a field with no name",
  );
  const long = snippetOf(entry("👩‍💻".repeat(120)), "");
  assert.equal([...new Intl.Segmenter().segment(long)].length, 91);
  assert.ok(long.endsWith("…"));
});

const MAPS: Mention = { kind: "entry", id: 2, title: "Map renderer", org: "Lumen Atlas" };
const TERN: Mention = { kind: "application", id: 3, title: "Mobile Engineer", org: "Tern Labs" };

void test("what a message mentions is put aside with it and comes back with it", () => {
  const draft = { ...EMPTY, text: "Short.", mentions: [MAPS] };
  assert.equal(putBlock({ ...EMPTY, mentions: [MAPS] }, false), undefined);
  assert.deepEqual(emptied(draft, draft), EMPTY);
  const { box, whole } = takenBack(
    { ...EMPTY, mentions: [TERN] },
    { ...entry("Short."), mentions: [MAPS] },
  );
  assert.deepEqual([box.mentions, box.text, whole], [[TERN, MAPS], "Short.", true]);
});

void test("a message comes back in full or stays when the box has no room for what it mentions", () => {
  const mentions = Array.from({ length: MENTIONS_MOST }, (_, at) => ({ ...MAPS, id: at + 5 }));
  const { whole } = takenBack({ ...EMPTY, mentions }, { ...entry("Short."), mentions: [TERN] });
  assert.equal(whole, false);
});
