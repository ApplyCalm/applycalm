// The message box and the list of messages put aside, as one changes the other. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Stash } from "@applycalm/core/stashed-message";
import type { StashCalls } from "../../../src/shared/message-stash.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import {
  dropNow,
  putNow,
  readNow,
  stashes,
  takeNow,
} from "../../../src/renderer/workspace/stash-box.ts";

const ID = "0b0c6a52-5b1e-4d0e-9a51-2f0a3f1f7c11";
const held = (...texts: readonly string[]): Stash =>
  texts.map((text, at) => ({
    id: ID.replace(/^0/, String(at)),
    at: "2026-12-24",
    text,
    fields: [],
  }));

/** The calls of the preload script, over a list that `during` runs before each change of. */
function callsOver(start: Stash, during: () => void = () => {}) {
  let list = start;
  const asked: string[] = [];
  const calls: StashCalls = {
    stashedMessages: async () => list,
    putMessageAside: async ({ text }) => {
      asked.push(`put ${text}`);
      during();
      return (list = [...held(text), ...list]);
    },
    dropStashed: async ({ id }) => {
      asked.push("drop");
      during();
      return (list = list.filter((message) => message.id !== id));
    },
  };
  return { calls, asked };
}
const write = (key: string, text: string) => boxes.change(key, (now) => ({ ...now, text }));
const now = (key: string) => {
  const { held: list, problem } = stashes.get(key);
  return { text: boxes.get(key).text, list: list.map(({ text }) => text), problem };
};
const fail = () => {
  throw new Error("The disk is full");
};

void test("the box empties once its message is kept, and a second press meanwhile puts none aside", async () => {
  write("1", "Lead with the maps.");
  const { calls, asked } = callsOver([]);
  const first = putNow("1", calls);
  assert.equal(boxes.get("1").text, "Lead with the maps.");
  assert.deepEqual(await Promise.all([first, putNow("1", calls)]), [true, false]);
  assert.deepEqual(asked, ["put Lead with the maps."]);
  assert.deepEqual(now("1"), { text: "", list: ["Lead with the maps."], problem: undefined });
});

void test("what the person wrote while the message was being kept stays in the box", async () => {
  write("2", "Lead with the maps.");
  const { calls } = callsOver([], () => write("2", "Lead with the maps. And"));
  await putNow("2", calls);
  assert.equal(now("2").text, "Lead with the maps. And");
});

void test("a message that was not kept stays in the box, and the list says so until the next try", async () => {
  write("3", "Lead with the maps.");
  await assert.rejects(putNow("3", callsOver([], fail).calls), /disk is full/);
  assert.deepEqual(now("3"), { text: "Lead with the maps.", list: [], problem: "put" });
  await putNow("3", callsOver([]).calls);
  assert.deepEqual(now("3"), { text: "", list: ["Lead with the maps."], problem: undefined });
});

void test("a message taken back leaves the list, and comes back once however often it is pressed", async () => {
  const { calls } = callsOver(held("One.", "Two."));
  await readNow("4", calls);
  const [one] = stashes.get("4").held;
  assert.ok(one !== undefined);
  assert.deepEqual(await Promise.all([takeNow("4", one, calls), takeNow("4", one, calls)]), [
    true,
    false,
  ]);
  assert.deepEqual(now("4"), { text: "One.", list: ["Two."], problem: undefined });
});

void test("a message the app could not take out of the list is in the box all the same", async () => {
  const { calls } = callsOver(held("One."), fail);
  await readNow("5", calls);
  const [one] = stashes.get("5").held;
  assert.ok(one !== undefined);
  await assert.rejects(takeNow("5", one, calls), /disk is full/);
  assert.deepEqual(now("5"), { text: "One.", list: ["One."], problem: "drop" });
});

void test("a message taken out of the list never reaches the box", async () => {
  const { calls } = callsOver(held("One.", "Two."));
  await readNow("6", calls);
  const [one] = stashes.get("6").held;
  assert.ok(one !== undefined);
  await dropNow("6", one.id, calls);
  assert.deepEqual(now("6"), { text: "", list: ["Two."], problem: undefined });
});
