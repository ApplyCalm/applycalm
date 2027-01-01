// The message box and the list of messages put aside, as one changes the other. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turnOver } from "node:timers/promises";
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import type { Stash } from "@applycalm/core/stashed-message";
import type { StashCalls } from "../../../src/shared/message-stash.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import {
  deleteNow,
  fade,
  openNow,
  putNow,
  readIfMentioned,
  readNow,
  stashes,
  takeNow,
  undoNow,
} from "../../../src/renderer/workspace/stash-box.ts";
import { counted } from "../../held.ts";

const messageAt = (text: string, at: number) => ({
  id: `${at.toString(16).padStart(8, "0")}-5b1e-4d0e-9a51-2f0a3f1f7c11`,
  at: "2026-12-24",
  text,
  fields: [],
});
const held = (...texts: readonly string[]): Stash => texts.map(messageAt);

/** The calls of the preload script, over a list that `during` runs before each change of. */
function callsOver(start: Stash, during: () => void = () => {}) {
  let list = start;
  let next = start.length;
  const asked: string[] = [];
  const calls: StashCalls = {
    stashedMessages: async () => list,
    putMessageAside: async ({ text }) => {
      asked.push(`put ${text}`);
      during();
      const message = messageAt(text, next);
      next += 1;
      return (list = [message, ...list]);
    },
    dropStashed: async ({ id }) => {
      asked.push("drop");
      during();
      return (list = list.filter((message) => message.id !== id));
    },
  };
  return { calls, asked };
}
const field = (nth: number): PointedField => ({
  question: `Question ${nth}`,
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
});
const write = (key: string, text: string) => boxes.change(key, (now) => ({ ...now, text }));
const now = (key: string) => {
  const { held: list, problem } = stashes.get(key);
  return { text: boxes.get(key).text, list: list.map(({ text }) => text), problem };
};
const fail = () => {
  throw new Error("The disk is full");
};

void test("the box empties once its message is kept, and a second press meanwhile puts none aside", async () => {
  write("stash-1", "Lead with the maps.");
  const { calls, asked } = callsOver([]);
  const first = putNow("stash-1", calls);
  assert.equal(boxes.get("stash-1").text, "Lead with the maps.");
  assert.deepEqual(await Promise.all([first, putNow("stash-1", calls)]), [true, false]);
  assert.deepEqual(asked, ["put Lead with the maps."]);
  assert.deepEqual(now("stash-1"), { text: "", list: ["Lead with the maps."], problem: undefined });
});

void test("dropping a newly stashed message leaves the one before it", async () => {
  const key = "stash-insert";
  const { calls } = callsOver(held("One."));
  await readNow(key, calls);
  write(key, "Two.");
  await putNow(key, calls);
  const [two] = stashes.get(key).held;
  assert.ok(two && two.text === "Two.");
  await deleteNow(key, two, calls);
  assert.deepEqual(now(key).list, ["One."]);
});

void test("what the person wrote while the message was being kept stays in the box", async () => {
  write("stash-2", "Lead with the maps.");
  const { calls } = callsOver([], () => write("stash-2", "Lead with the maps. And"));
  await putNow("stash-2", calls);
  assert.equal(now("stash-2").text, "Lead with the maps. And");
});

void test("a message that was not kept stays in the box, and the list says so until the next try", async () => {
  write("stash-3", "Lead with the maps.");
  await assert.rejects(putNow("stash-3", callsOver([], fail).calls), /disk is full/);
  assert.deepEqual(now("stash-3"), { text: "Lead with the maps.", list: [], problem: "put" });
  await putNow("stash-3", callsOver([]).calls);
  assert.deepEqual(now("stash-3"), { text: "", list: ["Lead with the maps."], problem: undefined });
});

void test("a message taken back leaves the list, and comes back once however often it is pressed", async () => {
  const { calls } = callsOver(held("One.", "Two."));
  await readNow("stash-4", calls);
  const [one] = stashes.get("stash-4").held;
  assert.ok(one !== undefined);
  assert.deepEqual(
    await Promise.all([takeNow("stash-4", one, calls), takeNow("stash-4", one, calls)]),
    [true, false],
  );
  assert.deepEqual(now("stash-4"), { text: "One.", list: ["Two."], problem: undefined });
});

void test("a message the app could not take out of the list leaves the box as it was, so a second try adds it once", async () => {
  write("stash-5", "Mine.");
  const { calls } = callsOver(held("One."), fail);
  await readNow("stash-5", calls);
  const [one] = stashes.get("stash-5").held;
  assert.ok(one !== undefined);
  await assert.rejects(takeNow("stash-5", one, calls), /disk is full/);
  assert.deepEqual(now("stash-5"), { text: "Mine.", list: ["One."], problem: "drop" });
  await takeNow("stash-5", one, callsOver(held("One.")).calls);
  assert.deepEqual(now("stash-5"), { text: "Mine.\n\nOne.", list: [], problem: undefined });
});

void test("words the person wrote while a take-back failed stay in the box", async () => {
  const { calls } = callsOver(held("One."), () => {
    write("stash-7", "One. And more.");
    fail();
  });
  await readNow("stash-7", calls);
  const [one] = stashes.get("stash-7").held;
  assert.ok(one !== undefined);
  await assert.rejects(takeNow("stash-7", one, calls), /disk is full/);
  assert.equal(now("stash-7").text, "One. And more.");
});

void test("a message whose fields do not all fit moves nothing, and the list says so", async () => {
  const full = Array.from({ length: FIELDS_MOST }, (_, at) => field(at));
  boxes.change("stash-8", (box) => ({ ...box, text: "Mine.", fields: full }));
  const [one] = held("One.").map((message) => ({ ...message, fields: [field(50)] }));
  assert.ok(one !== undefined);
  const { calls, asked } = callsOver([one]);
  await readNow("stash-8", calls);
  assert.equal(await takeNow("stash-8", one, calls), false);
  assert.deepEqual(asked, []);
  assert.deepEqual(boxes.get("stash-8").fields, full);
  assert.deepEqual(now("stash-8"), { text: "Mine.", list: ["One."], problem: "fields" });
});

void test("a list that was never read is known as such, whatever failed after", async () => {
  write("stash-9", "Lead with the maps.");
  const none = { ...callsOver([], fail).calls, stashedMessages: async () => fail() };
  await assert.rejects(readNow("stash-9", none), /disk is full/);
  await assert.rejects(putNow("stash-9", none), /disk is full/);
  assert.deepEqual([stashes.get("stash-9").read, stashes.get("stash-9").problem], [false, "put"]);
  await readNow("stash-9", callsOver(held("One.")).calls);
  assert.deepEqual([stashes.get("stash-9").read, now("stash-9").list], [true, ["One."]]);
  // An application with nothing put aside is one that was read too.
  await readNow("stash-10", callsOver([]).calls);
  assert.equal(stashes.get("stash-10").read, true);
});

/** The failures that reach the page while `run` goes, heard in place of the test runner. */
async function unheard(run: () => void): Promise<readonly unknown[]> {
  const event = "unhandledRejection";
  const runner = process.listeners(event);
  const failures: unknown[] = [];
  process.removeAllListeners(event);
  process.on(event, (error) => failures.push(error));
  try {
    run();
    await turnOver();
  } finally {
    process.removeAllListeners(event);
    for (const listener of runner) process.on(event, listener);
  }
  return failures;
}

void test("a failed read that nobody waits for is an error of the page, once for all who asked", async () => {
  const none = { ...callsOver([]).calls, stashedMessages: async () => fail() };
  const failures = await unheard(() => {
    void readNow("stash-23", none);
    void readNow("stash-23", none);
  });
  assert.deepEqual(failures.map(String), ["Error: The disk is full"]);
  assert.equal(now("stash-23").problem, "read");
});

/** What the menu offers to put back, by its words. */
const offered = (key: string) => stashes.get(key).deleted.map(({ text }) => text);

void test("deleted messages come back together, the oldest first, so the newest of them stands first", async () => {
  const start = held("Three.", "Two.", "One.").map((message, at) => ({
    ...message,
    at: `2026-12-2${4 - at}`,
  }));
  const { calls, asked } = callsOver(start);
  await readNow("stash-11", calls);
  const [three, two] = start;
  assert.ok(three !== undefined && two !== undefined);
  await deleteNow("stash-11", two, calls);
  await deleteNow("stash-11", three, calls);
  assert.deepEqual([now("stash-11").list, offered("stash-11")], [["One."], ["Two.", "Three."]]);
  await Promise.all([undoNow("stash-11", calls), undoNow("stash-11", calls)]);
  assert.deepEqual(asked, ["drop", "drop", "put Two.", "put Three."]);
  assert.deepEqual(now("stash-11"), {
    text: "",
    list: ["Three.", "Two.", "One."],
    problem: undefined,
  });
  assert.deepEqual([offered("stash-11"), stashes.get("stash-11").said], [[], "back"]);
});

void test("a deleted message the app could not put back is still offered, until a try works", async () => {
  const { calls } = callsOver(held("One."));
  await readNow("stash-12", calls);
  const [one] = stashes.get("stash-12").held;
  assert.ok(one !== undefined);
  await deleteNow("stash-12", one, calls);
  await assert.rejects(undoNow("stash-12", callsOver([], fail).calls), /disk is full/);
  assert.deepEqual([offered("stash-12"), now("stash-12").problem], [["One."], "undo"]);
  // The words of a failure stay, and so does what they are about.
  fade("stash-12");
  assert.deepEqual(offered("stash-12"), ["One."]);
  await undoNow("stash-12", calls);
  assert.deepEqual(
    [offered("stash-12"), now("stash-12").list, now("stash-12").problem],
    [[], ["One."], undefined],
  );
});

/** An application whose only message was deleted, and whose undo then failed. */
async function undoFailedIn(key: string) {
  const works = callsOver(held("One."));
  await readNow(key, works.calls);
  const [one] = stashes.get(key).held;
  assert.ok(one !== undefined);
  await deleteNow(key, one, works.calls);
  await assert.rejects(undoNow(key, callsOver([], fail).calls), /disk is full/);
  return works;
}

void test("a deleted message an undo failed on is still offered after the person was in another application", async () => {
  const { calls } = await undoFailedIn("stash-15");
  // Leaving ends what the menu offers, and coming back reads the list.
  fade("stash-15");
  await readNow("stash-15", calls);
  fade("stash-15");
  assert.deepEqual([offered("stash-15"), now("stash-15").problem], [["One."], undefined]);
  await undoNow("stash-15", calls);
  assert.deepEqual([offered("stash-15"), now("stash-15").list], [[], ["One."]]);
  // What is deleted after that goes for good as ever.
  const [one] = stashes.get("stash-15").held;
  assert.ok(one !== undefined);
  await deleteNow("stash-15", one, calls);
  fade("stash-15");
  assert.deepEqual(offered("stash-15"), []);
});

void test("a deleted message an undo failed on is still offered after another was put aside, and comes back before one deleted later", async () => {
  const { calls, asked } = await undoFailedIn("stash-16");
  write("stash-16", "Two.");
  await putNow("stash-16", calls);
  fade("stash-16");
  assert.deepEqual([stashes.get("stash-16").said, offered("stash-16")], [undefined, ["One."]]);
  // One deleted to make room is older than the one that waits for it.
  const [two] = stashes.get("stash-16").held;
  assert.ok(two !== undefined);
  await deleteNow("stash-16", { ...two, at: "2026-12-01" }, calls);
  await undoNow("stash-16", calls);
  assert.deepEqual(asked.slice(-2), ["put One.", "put Two."]);
});

void test("the menu reads the list as it opens when it was never read or its last read failed, and then alone", async () => {
  const { calls } = callsOver(held("One."));
  const broken = { ...calls, stashedMessages: async () => fail() };
  await openNow("stash-17", calls);
  assert.deepEqual(now("stash-17").list, ["One."]);
  // A list that is known is not read for each opening.
  await openNow("stash-17", broken);
  await assert.rejects(readNow("stash-17", broken), /disk is full/);
  assert.equal(now("stash-17").problem, "read");
  // Its Try again stands on those words, so they stay while the list is read once more.
  const again = Promise.withResolvers<never>();
  const reading = readNow("stash-17", { ...broken, stashedMessages: () => again.promise });
  await Promise.resolve();
  assert.equal(now("stash-17").problem, "read");
  again.reject(new Error("The disk is full"));
  await assert.rejects(reading, /disk is full/);
  await openNow("stash-17", callsOver(held("One.", "Two.")).calls);
  assert.deepEqual([now("stash-17").list, now("stash-17").problem], [["One.", "Two."], undefined]);
  // The words of another failure stand as the menu opens with them.
  write("stash-17", "Mine.");
  await assert.rejects(putNow("stash-17", callsOver([], fail).calls), /disk is full/);
  await openNow("stash-17", calls);
  assert.equal(now("stash-17").problem, "put");
});

void test("the list is read again when an application one of its messages mentions changed", async () => {
  const mention = { kind: "application" as const, id: 7, title: "Engineer", org: "Tern Labs" };
  const naming = held("One.", "Two.").map((message, at) =>
    at === 0 ? { ...message, mentions: [mention] } : message,
  );
  await readNow("stash-18", callsOver(naming).calls);
  const marked = callsOver(held("One.")).calls;
  await readIfMentioned("stash-18", "8", marked);
  assert.deepEqual(now("stash-18").list, ["One.", "Two."]);
  await readIfMentioned("stash-18", "7", marked);
  assert.deepEqual(now("stash-18").list, ["One."]);
});

/** The same calls, whose next read of the list answers only once `answer` is called. */
function readHeld(calls: StashCalls) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const stashedMessages = async (application: string) => {
    await promise;
    return calls.stashedMessages(application);
  };
  return { calls: { ...calls, stashedMessages }, answer: resolve };
}

/** An application whose only message was just deleted. */
async function deletedIn(key: string, calls: StashCalls) {
  await readNow(key, calls);
  const [one] = stashes.get(key).held;
  assert.ok(one !== undefined);
  await deleteNow(key, one, calls);
}

void test("an undo pressed while the list is read again puts the message back once the read is over", async () => {
  const { calls, asked } = callsOver(held("One."));
  await deletedIn("stash-19", calls);
  const slow = readHeld(calls);
  const reading = readNow("stash-19", slow.calls);
  const undone = undoNow("stash-19", calls);
  // The seconds of the offer end meanwhile, and a second press puts back no second one.
  fade("stash-19");
  assert.deepEqual(offered("stash-19"), ["One."]);
  const again = undoNow("stash-19", calls);
  slow.answer();
  await Promise.all([reading, undone, again]);
  assert.deepEqual(asked, ["drop", "put One."]);
  assert.deepEqual([now("stash-19").list, offered("stash-19")], [["One."], []]);
  assert.equal(stashes.get("stash-19").said, "back");
});

void test("an undo that waited for a read and then failed is still offered", async () => {
  const { calls } = callsOver(held("One."));
  await deletedIn("stash-20", calls);
  const slow = readHeld(calls);
  const reading = readNow("stash-20", slow.calls);
  const undone = undoNow("stash-20", callsOver([], fail).calls);
  fade("stash-20");
  slow.answer();
  await reading;
  await assert.rejects(undone, /disk is full/);
  assert.deepEqual([offered("stash-20"), now("stash-20").problem], [["One."], "undo"]);
});

void test("an undo pressed while another message is deleted puts both back", async () => {
  const { calls } = callsOver(held("One.", "Two."));
  await deletedIn("stash-21", calls);
  const [two] = stashes.get("stash-21").held;
  assert.ok(two !== undefined);
  await Promise.all([deleteNow("stash-21", two, calls), undoNow("stash-21", calls)]);
  assert.deepEqual([now("stash-21").list.toSorted(), offered("stash-21")], [["One.", "Two."], []]);
});

void test("a list to read again while a message is put aside is read once that is over", async () => {
  write("stash-22", "Mine.");
  const { calls } = callsOver(held("One."));
  await readNow("stash-22", calls);
  const marked = { ...calls, stashedMessages: async () => held("Marked.") };
  await Promise.all([
    putNow("stash-22", calls),
    readNow("stash-22", marked),
    readNow("stash-22", marked),
  ]);
  assert.deepEqual(now("stash-22").list, ["Marked."]);
});

void test("a message that was not deleted is not offered back, and one taken back is not either", async () => {
  const { calls } = callsOver(held("One."), fail);
  await readNow("stash-13", calls);
  const [one] = stashes.get("stash-13").held;
  assert.ok(one !== undefined);
  await assert.rejects(deleteNow("stash-13", one, calls), /disk is full/);
  assert.deepEqual([offered("stash-13"), now("stash-13").problem], [[], "drop"]);
  const works = callsOver(held("One.")).calls;
  await Promise.all([takeNow("stash-13", one, works), deleteNow("stash-13", one, works)]);
  assert.deepEqual([offered("stash-13"), now("stash-13").text], [[], "One."]);
});

void test("what a step says goes after some seconds, and the list stays", async () => {
  write("stash-14", "Lead with the maps.");
  const { calls } = callsOver(held("Old.", "One."));
  await putNow("stash-14", calls);
  assert.equal(stashes.get("stash-14").said, "kept");
  const [, , one] = stashes.get("stash-14").held;
  assert.ok(one !== undefined);
  await deleteNow("stash-14", one, calls);
  fade("stash-14");
  assert.deepEqual([stashes.get("stash-14").said, offered("stash-14")], [undefined, []]);
  assert.deepEqual(now("stash-14").list, ["Lead with the maps.", "Old."]);
});

void test("a list that was read keeps nothing of the read, nor of why one failed", async () => {
  const { calls } = callsOver([]);
  // Why a read failed, which its own caller alone needs.
  const reasons = counted();
  const stashedMessages = () => {
    const reason = new Error("lost");
    reasons.add(reason);
    return Promise.reject(reason);
  };
  const lost = { ...calls, stashedMessages };
  const reads = async () => {
    for (let at = 30; at < 38; at += 1) await assert.rejects(readNow(`stash-${at}`, lost));
  };
  await reads();
  assert.equal(reasons.made(), 8);
  assert.equal(await reasons.held(0), 0);
  assert.equal(now("stash-30").problem, "read");
});
