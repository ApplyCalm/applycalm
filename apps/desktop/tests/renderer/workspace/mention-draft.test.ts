// What the message box names with "@" besides a model: other applications and entries of the
// profile (docs/T3_FEATURES.md §3). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Mention, MENTIONS_MOST } from "@applycalm/core/mentions";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import { named as found } from "../../../src/renderer/workspace/model-mention.ts";
import {
  mentionName,
  mentionsBack,
  mentionsLeft,
  withMention,
  withoutMentionOf,
  withoutNameOf,
} from "../../../src/renderer/workspace/mention-draft.ts";

const EMPTY = boxes.get("none");
const named = (kind: Mention["kind"], id: number, title: string, org: string): Mention => ({
  kind,
  id,
  title,
  org,
});
const LUMEN = named("application", 2, "Frontend Engineer", "Lumen Atlas");
const TERN = named("application", 3, "Mobile Engineer", "Tern Labs");
const MAPS = named("entry", 2, "Map renderer", "Lumen Atlas");
const titles = (mentions: readonly Mention[]) => mentions.map(({ title }) => title);

void test("something named twice stands once, and an entry with an application's number beside it", () => {
  const twice = withMention(withMention(EMPTY, LUMEN), LUMEN);
  assert.deepEqual(twice.mentions, [LUMEN]);
  const both = withMention(twice, MAPS);
  assert.deepEqual(both.mentions, [LUMEN, MAPS]);
  assert.deepEqual(withoutMentionOf(both, LUMEN).mentions, [MAPS]);
});

void test("what was deleted stays in the message with no name, and the others keep theirs", () => {
  const box = withoutNameOf(withMention(withMention(EMPTY, LUMEN), TERN), LUMEN);
  assert.deepEqual(box.mentions, [
    { kind: "application", id: LUMEN.id, title: "", org: "", deleted: true },
    TERN,
  ]);
});

void test("a message that names the most it holds takes no more", () => {
  let box = EMPTY;
  for (let id = 1; id <= MENTIONS_MOST + 1; id += 1)
    box = withMention(box, named("entry", id, `Entry ${id}`, ""));
  assert.equal(box.mentions.length, MENTIONS_MOST);
  assert.equal(titles(box.mentions).at(-1), `Entry ${MENTIONS_MOST}`);
});

void test("what a message that was not kept named comes back before what was named since", () => {
  const since = withMention(withMention(EMPTY, TERN), LUMEN);
  assert.deepEqual(mentionsBack(since, [LUMEN, MAPS]).mentions, [LUMEN, MAPS, TERN]);
});

void test("the menu offers what the message does not name yet, and nothing once it is full", () => {
  assert.deepEqual(mentionsLeft([LUMEN, TERN, MAPS], [LUMEN]), [TERN, MAPS]);
  const full = Array.from({ length: MENTIONS_MOST }, (_, at) => named("entry", at + 9, "Work", ""));
  assert.deepEqual(mentionsLeft([LUMEN, TERN, MAPS], full), []);
});

void test("a search finds the role, the title and the company by the start of any word", () => {
  const all = [LUMEN, TERN, MAPS];
  const finds = (query: string) => found([all], mentionName, query);
  assert.deepEqual(finds(""), all);
  assert.deepEqual(finds("atl"), [LUMEN, MAPS]);
  assert.deepEqual(finds("MOB"), [TERN]);
  // A name has no space in the box's words, so its words may run together or have a mark between.
  assert.deepEqual(finds("lumenatlas"), [LUMEN, MAPS]);
  assert.deepEqual(finds("map-renderer"), [MAPS]);
  assert.deepEqual(finds("opus"), []);
});
