// What Codex has begun and not ended, which the cards of its requests take their words from
// (ARCHITECTURE §3.3, "User override"). The shapes are Codex 0.180.0's own.
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import type { HarnessAsk } from "../../src/asks.ts";
import { ownSetupAnswers } from "../../src/codex/approvals.ts";
import { makeAtWork } from "../../src/codex/at-work.ts";

const TURN = { threadId: "thread-1", turnId: "turn-1" };
const started = (item: unknown) => ({ method: "item/started", params: { ...TURN, item } });
const completed = (item: unknown) => ({ method: "item/completed", params: { ...TURN, item } });
const changing = (...changes: readonly unknown[]) => ({ type: "fileChange", id: "files", changes });

/** The changes kept for a card once Codex begins `changes`. */
function kept(...changes: readonly unknown[]) {
  const work = makeAtWork();
  work.heard(started(changing(...changes)));
  return work.files.get("files");
}

const add = (diff?: string) => ({ path: "/w/a.md", kind: { type: "add" }, diff });

void test("each line of a file that comes or goes has the mark a diff gives it", () => {
  const gone = { path: "/w/d.md", kind: { type: "delete", move_path: null }, diff: "Gone" };
  assert.deepEqual(kept(add("Dear reader,\r\n\n+Hello\rThere\n"), gone), [
    { change: "add", path: "/w/a.md", diff: "+Dear reader,\r\n+\n++Hello\rThere" },
    { change: "delete", path: "/w/d.md", diff: "-Gone" },
  ]);
});

void test("a changed file keeps Codex's diff, without the line on where it moves", () => {
  const diff = "@@ -1 +1 @@\n-Old\n+New\n";
  const update = { path: "/w/b.md", kind: { type: "update", move_path: null }, diff };
  const shown = { change: "update", path: "/w/b.md", diff: "@@ -1 +1 @@\n-Old\n+New" };
  assert.deepEqual(kept(update), [shown]);
  const kind = { type: "update", move_path: "/w/c.md" };
  const moved = { ...update, kind, diff: `${diff}\n\nMoved to: /w/c.md` };
  assert.deepEqual(kept(moved), [{ ...shown, movedTo: "/w/c.md" }]);
});

void test("an empty file and a move alone are changes with no text", () => {
  const kind = { type: "update", move_path: "/w/c.md" };
  assert.deepEqual(kept(add(""), { path: "/w/b.md", kind, diff: "\n\nMoved to: /w/c.md" }), [
    { change: "add", path: "/w/a.md", diff: "" },
    { change: "update", path: "/w/b.md", movedTo: "/w/c.md", diff: "" },
  ]);
});

void test("one change that shows no text for what it writes leaves nothing to ask", () => {
  assert.equal(kept(add("Hello"), add()), undefined);
  const silent = { path: "/w/b.md", kind: { type: "update" }, diff: "" };
  assert.equal(kept(add("Hello"), silent), undefined);
  assert.equal(kept(), undefined);
});

void test("a change and a command stay from their start to their end", () => {
  const work = makeAtWork();
  const command = { type: "commandExecution", id: "terminal", command: "python3 -i" };
  work.heard(started(command));
  work.heard(started(changing(add("Hello"))));
  work.heard({ method: "item/updated", params: { ...TURN, item: { ...command, command: "ls" } } });
  assert.equal(work.commands.get("terminal"), "python3 -i");
  work.heard(completed(command));
  assert.equal(work.commands.size, 0);
  assert.equal(work.files.size, 1);
  work.heard(completed(changing(add("Hello"))));
  assert.equal(work.files.size, 0);
});

/** How many cards a request to make `change` puts up, and what a yes after `meanwhile` answers. */
async function cards(change: unknown, meanwhile?: () => void) {
  const asked: HarnessAsk[] = [];
  const stood: boolean[] = [];
  const { answer, heard } = ownSetupAnswers(async (ask, _gone, stands) => {
    asked.push(ask);
    stood.push(await stands());
    meanwhile?.();
    if (meanwhile !== undefined) stood.push(await stands());
    return { allowed: true };
  });
  await Effect.runPromise(heard(started(changing(change))));
  const method = "item/fileChange/requestApproval";
  const answered = await Effect.runPromise(answer(method, { ...TURN, itemId: "files" }, 1));
  return { asked: asked.length, answered, stood };
}

void test("a change that would write over a file nobody was shown gets no card", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-over-"));
  const at = (name: string) => join(folder, name);
  writeFileSync(at("kept.md"), "Kept");
  symlinkSync(at("nowhere"), at("link.md"));
  const moved = (move_path: string) => ({
    path: at("kept.md"),
    kind: { type: "update", move_path },
    diff: `\n\nMoved to: ${move_path}`,
  });
  const [shown, refused] = [
    { asked: 1, answered: { decision: "accept" }, stood: [true] },
    { asked: 0, answered: { decision: "decline" }, stood: [] },
  ];
  try {
    assert.deepEqual(await cards({ ...add("Hello"), path: at("new.md") }), shown);
    assert.deepEqual(await cards(moved(at("new.md"))), shown);
    assert.deepEqual(await cards({ ...add("Hello"), path: at("kept.md") }), refused);
    assert.deepEqual(await cards({ ...add(""), path: at("link.md") }), refused);
    assert.deepEqual(await cards(moved(at("link.md"))), refused);
    // A place that cannot be looked up is no sign that nothing is there.
    assert.deepEqual(await cards({ ...add("Hello"), path: "new.md" }), refused);
    // Windows signs in to the computer such a path names, only to look the file up.
    assert.deepEqual(await cards({ ...add("Hello"), path: "//made-up/share/new.md" }), refused);
    assert.deepEqual(await cards(moved("\\\\made-up\\share\\new.md")), refused);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a yes to a change is a no once a file stands where it writes", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-meanwhile-"));
  const at = (name: string) => join(folder, name);
  const appears = (name: string) => () => writeFileSync(at(name), "Somebody else's");
  const overtaken = { asked: 1, answered: { decision: "decline" }, stood: [true, false] };
  try {
    const added = { ...add("Hello"), path: at("new.md") };
    assert.deepEqual(await cards(added, appears("new.md")), overtaken);
    writeFileSync(at("old.md"), "Kept");
    const move_path = at("moved.md");
    const moved = { path: at("old.md"), kind: { type: "update", move_path }, diff: "" };
    assert.deepEqual(await cards(moved, appears("moved.md")), overtaken);
    // A file beside the target changes nothing.
    const beside = { ...added, path: at("second.md") };
    assert.deepEqual(await cards(beside, appears("third.md")), {
      asked: 1,
      answered: { decision: "accept" },
      stood: [true, true],
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
});

/** A folder of made-up files, by its real path, with a link to its folder `real` in it. */
function linked(name: string) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), `applycalm-${name}-`)));
  const at = (...names: readonly string[]) => join(folder, ...names);
  mkdirSync(at("real"));
  symlinkSync(at("real"), at("letters"));
  return { at, remove: () => rmSync(folder, { recursive: true }) };
}

/** The places the card of `change` names, and what a yes to it answers. */
async function placesOf(change: unknown) {
  const places: unknown[] = [];
  const { answer, heard } = ownSetupAnswers((ask) => {
    if (ask.kind === "files")
      places.push(...ask.changes.map(({ path, movedTo }) => [path, movedTo]));
    return Promise.resolve({ allowed: true });
  });
  await Effect.runPromise(heard(started(changing(change))));
  const method = "item/fileChange/requestApproval";
  await Effect.runPromise(answer(method, { ...TURN, itemId: "files" }, 1));
  return places;
}

void test("a card names the place a change reaches, past every link on the way", async () => {
  const { at, remove } = linked("place");
  const update = { path: at("draft.md"), kind: { type: "update" }, diff: "@@ -1 +1 @@\n-A\n+B" };
  try {
    writeFileSync(at("real", "kept.md"), "Kept");
    symlinkSync(at("real", "kept.md"), at("draft.md"));
    const added = { ...add("Hello"), path: at("letters", "sub", "new.md") };
    assert.deepEqual(await placesOf(added), [[at("real", "sub", "new.md"), undefined]]);
    assert.deepEqual(await placesOf(update), [[at("real", "kept.md"), undefined]]);
    // A move and a deletion take the link itself away, and leave the file it leads to.
    const move_path = at("letters", "moved.md");
    const moved = { ...update, kind: { type: "update", move_path } };
    assert.deepEqual(await placesOf(moved), [[at("draft.md"), at("real", "moved.md")]]);
    const gone = { path: at("draft.md"), kind: { type: "delete" }, diff: "Kept" };
    assert.deepEqual(await placesOf(gone), [[at("draft.md"), undefined]]);
    // Nobody can say where a path without its folder leads.
    assert.deepEqual(await placesOf({ ...update, path: "draft.md" }), []);
  } finally {
    remove();
  }
});

void test("a yes is a no once a link on the way leads to another place", async () => {
  const { at, remove } = linked("turned");
  const turned = { asked: 1, answered: { decision: "decline" }, stood: [true, false] };
  const turn = (link: string, to: string) => () => {
    unlinkSync(at(link));
    symlinkSync(at(to), at(link));
  };
  try {
    mkdirSync(at("other"));
    const added = { ...add("Hello"), path: at("letters", "new.md") };
    assert.deepEqual(await cards(added, turn("letters", "other")), turned);
    const update = { kind: { type: "update" }, diff: "@@ -1 +1 @@\n-A\n+B" };
    symlinkSync(at("real"), at("draft.md"));
    const changed = { ...update, path: at("draft.md") };
    assert.deepEqual(await cards(changed, turn("draft.md", "other")), turned);
  } finally {
    remove();
  }
});

void test("a yes to delete a file is a no once the file holds something else", async () => {
  const { at, remove } = linked("deleted");
  try {
    writeFileSync(at("old.md"), "Old");
    const gone = { path: at("old.md"), kind: { type: "delete" }, diff: "Old" };
    assert.deepEqual(await cards(gone, () => writeFileSync(at("old.md"), "New work")), {
      asked: 1,
      answered: { decision: "decline" },
      stood: [true, false],
    });
    assert.deepEqual((await cards(gone, () => undefined)).answered, { decision: "accept" });
  } finally {
    remove();
  }
});
