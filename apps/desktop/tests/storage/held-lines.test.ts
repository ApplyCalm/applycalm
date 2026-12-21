// The lines of the forms the guard held, kept on the application whose turn uses the tab
// (ARCHITECTURE §4.4), on a real workspace file. Send it needs a form a tab really holds, so
// held.e2e.ts and held-line.e2e.ts send one.
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { heldLines } from "../../src/main/held-lines.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const runs = testFolder("held-lines");

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const form = (id: string) => ({ id, tab: 3, site: SITE });
const heldNote = (id: string) => ({ kind: "held", form: id, site: SITE });

/** A new application at work, with a run, in `workspace`. */
async function atWork(workspace: ReturnType<typeof openWorkspace>, company: string) {
  const application = await workspace(
    addApplication({
      company,
      roleTitle: "Frontend Engineer, Maps",
      location: null,
      sourceUrl: "https://kestrelmaps.example/careers/frontend-maps",
      status: "in_progress",
    }),
  );
  await workspace(startRun(application, "codex"));
  return application;
}

/** Waits on the changes the page is told of, which `told` holds as `telling` tells of each. */
function waitsOn(told: readonly number[], telling: EventEmitter) {
  return {
    /** Waits until the page was told of `count` changes in all. */
    untilTold: async (count: number) => {
      while (told.length < count) await once(telling, "told");
    },
    /** Waits until the page was told of a change to `changed`. */
    untilToldOf: async (changed: number) => {
      while (!told.includes(changed)) await once(telling, "told");
    },
  };
}

/** Held lines on a new workspace, with one application at work, for which `line` says a line shows. */
async function lines(line: (application: number) => number | undefined) {
  const workspace = openWorkspace(mkdtempSync(join(runs, "held-lines-")));
  const application = await atWork(workspace, "Kestrel Maps");
  const told: number[] = [];
  const telling = new EventEmitter();
  const given = { times: 0 };
  const sentBy: number[] = [];
  // Set to refuse the next writes, as a full disk would, or the next handover of the tab.
  const refusing = { writes: 0, tab: false };
  // The application whose turn has the tab, when another's than the one at work.
  const using: { by?: number } = {};
  // What happens as the next write starts, as another turn taking the tab meanwhile.
  const during: { write?: () => void } = {};
  // What each note that was not kept reported, as the error log has it.
  const failures: string[] = [];
  const held = heldLines({
    workspace: (effect) => {
      during.write?.();
      delete during.write;
      if (refusing.writes === 0) return workspace(effect);
      refusing.writes -= 1;
      return Promise.reject(new Error("The disk is full"));
    },
    lineFor: () => line(application),
    userOf: () => using.by ?? application,
    toPerson: () => {
      given.times += 1;
    },
    sends: (of) => {
      if (refusing.tab) {
        refusing.tab = false;
        throw new Error("The tab could not be given");
      }
      sentBy.push(of);
    },
    changed: (changed) => {
      told.push(changed);
      telling.emit("told");
    },
    failed: (error) => failures.push(String(error)),
  });
  const notes = async (of = application) =>
    (await workspace(runsOf(of))).flatMap((run) =>
      run.events.map(({ at: _at, ...event }) => event),
    );
  return {
    workspace,
    application,
    held,
    told,
    given,
    sentBy,
    refusing,
    using,
    during,
    failures,
    ...waitsOn(told, telling),
    notes,
  };
}

void test("a form held while a line can show it is noted, gives the person the tab, and is open until it ends", async () => {
  const { application, held, told, given, untilTold, notes } = await lines((id) => id);
  assert.equal(held.watch.takes(), true);
  held.watch.held(form("4f0c"), undefined);
  assert.equal(given.times, 1, "the tab is the person's at once");
  await untilTold(1);
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
  assert.deepEqual(held.open(application), ["4f0c"]);
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldEnded", form: "4f0c", sent: true },
  ]);
  assert.deepEqual(held.open(application), []);
  assert.deepEqual(told, [application, application]);
});

/** What a read of the job finds of `application`'s held forms: open, waiting and noted. */
const readOf = (lined: Awaited<ReturnType<typeof lines>>) =>
  lined.held.betweenNotes(async () => [
    lined.held.open(lined.application),
    lined.held.waiting(lined.application),
    await lined.notes(),
  ]);

void test("an end whose note is not kept is reported once, and its form waits to end until a read keeps the note", async () => {
  const lined = await lines((id) => id);
  const { held, told, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.ended(form("4f0c"), "sent");
  // Each read tries the end again first, and reads whether or not it is kept.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual([failures, told.length], [["Error: The disk is full"], 1]);
  const ended4f0c = { kind: "heldEnded", form: "4f0c", sent: true };
  assert.deepEqual(await readOf(lined), [[], [], [heldNote("4f0c"), ended4f0c]]);
  await untilTold(2);
});

void test("a newer form whose note is not kept shows no card, and the next form on its tab replaces it once both are kept", async () => {
  const lined = await lines((id) => id);
  const { application, held, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.held(form("9a1b"), "4f0c");
  // The tab holds the newer form while the one it replaced waits to end, as the notes say.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual(failures, ["Error: The disk is full"]);
  assert.deepEqual(held.formsOf(application), new Set(["9a1b"]));
  held.watch.held(form("c3d4"), "9a1b");
  await untilTold(3);
  assert.deepEqual(await readOf(lined), [["c3d4"], [], [heldNote("c3d4")]]);
});

void test("a read between the notes finds no note written while it reads", async () => {
  const { held, during, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const reading = { now: false, duringWrite: [] as boolean[] };
  during.write = () => reading.duringWrite.push(reading.now);
  const read = held.betweenNotes(async () => {
    reading.now = true;
    const first = await notes();
    // The form ends as the job is read, so its note waits for the read.
    held.watch.ended(form("4f0c"), "sent");
    const seen = [first, await notes()];
    reading.now = false;
    return seen;
  });
  const held4f0c = [heldNote("4f0c")];
  assert.deepEqual(await read, [held4f0c, held4f0c]);
  await untilTold(2);
  assert.deepEqual(reading.duringWrite, [false]);
});

void test("no line takes a form while a turn that never drives the tab works, so the guard cancels it", async () => {
  const { held } = await lines(() => undefined);
  assert.equal(held.watch.takes(), false);
});

void test("a newer form takes the line of the one it replaced: that note goes, and only the newer is open", async () => {
  const { application, held, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  held.watch.held(form("9a1b"), "4f0c");
  await untilTold(2);
  assert.deepEqual(await notes(), [{ kind: "held", form: "9a1b", site: SITE }]);
  assert.deepEqual(held.open(application), ["9a1b"]);
});

void test("a form that ends as soon as it is held is noted in that order, and is not open", async () => {
  const { application, held, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  held.watch.ended(form("4f0c"), "unsent");
  await untilTold(2);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldEnded", form: "4f0c", sent: false },
  ]);
  assert.deepEqual(held.open(application), []);
});

void test("a form gone waits, and is not open, until its note is kept, so a feed read meanwhile offers no Send it", async () => {
  const { workspace, application, held, during, untilTold } = await lines((id) => id);
  const other = await atWork(workspace, "Orchard Lane");
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const seen: string[][][] = [];
  // Another application's feed reads none of them.
  const read = () =>
    seen.push([held.open(application), held.waiting(application), held.waiting(other)]);
  // The end is written as the feed may read: the form still shows held, and its tab holds none.
  during.write = read;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(2);
  // A newer form takes its line the same way: the one it replaced is gone before its note is.
  held.watch.held(form("9a1b"), undefined);
  await untilTold(3);
  during.write = read;
  held.watch.held(form("c3d4"), "9a1b");
  await untilTold(4);
  read();
  assert.deepEqual(seen, [
    [[], ["4f0c"], []],
    [[], ["9a1b"], []],
    [["c3d4"], [], []],
  ]);
});

void test("a form Send it let go whose site gave no answer is noted so", async () => {
  const { held, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  held.watch.ended(form("4f0c"), "noAnswer");
  await untilTold(2);
  assert.deepEqual((await notes()).at(-1), {
    kind: "heldEnded",
    form: "4f0c",
    sent: false,
    noAnswer: true,
  });
});

void test("Send it on a form no line shows sends nothing and tells the page again", async () => {
  const { application, held, told, notes } = await lines((id) => id);
  await held.send(application, "c3d4");
  assert.deepEqual(told, [application]);
  assert.deepEqual(await notes(), []);
});

void test("Send it notes that it let the form go before the form goes, and the page is told", async () => {
  const { application, held, told, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  await held.send(application, "4f0c");
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldLetGo", form: "4f0c" },
  ]);
  assert.deepEqual(told, [application, application]);
});

void test("Send it on another application's form notes nothing", async () => {
  const { workspace, held, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const other = await atWork(workspace, "Orchard Lane");
  await held.send(other, "4f0c");
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
  assert.deepEqual(await notes(other), []);
});

void test("Send it gives the person the tab before it notes the form let go, on its own line only", async () => {
  const { workspace, application, held, sentBy, untilTold } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  await held.send(await atWork(workspace, "Orchard Lane"), "4f0c");
  assert.deepEqual(sentBy, []);
  const sending = held.send(application, "4f0c");
  // Before the note's write, so a turn whose harness starts meanwhile finds the tab the person's.
  assert.deepEqual(sentBy, [application]);
  await sending;
});

void test("Send it while another application's turn has the form's tab sends nothing, and works once it is back", async () => {
  const { workspace, application, held, sentBy, using, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  // That turn's harness may hand its agent the tab at any moment, so the form waits.
  using.by = await atWork(workspace, "Orchard Lane");
  await held.send(application, "4f0c");
  assert.deepEqual([sentBy, await notes()], [[], [{ kind: "held", form: "4f0c", site: SITE }]]);
  delete using.by;
  await held.send(application, "4f0c");
  assert.deepEqual(sentBy, [application]);
  assert.deepEqual((await notes()).at(-1), { kind: "heldLetGo", form: "4f0c" });
});

void test("a form whose tab another application's turn has waits on its line, and no more once the tab is back", async () => {
  const { workspace, application, held, using, untilTold } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  assert.deepEqual(held.waiting(application), []);
  const other = await atWork(workspace, "Orchard Lane");
  using.by = other;
  assert.deepEqual([held.waiting(application), held.waiting(other)], [["4f0c"], []]);
  delete using.by;
  assert.deepEqual(held.waiting(application), []);
});

void test("a form whose Send it is noting it let go waits once another application's turn takes its tab", async () => {
  const { workspace, application, held, using, during, untilTold } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const other = await atWork(workspace, "Orchard Lane");
  const seen: string[][] = [];
  during.write = () => {
    using.by = other;
    seen.push(held.waiting(application));
  };
  await held.send(application, "4f0c");
  // That press is taken back, so the card says why Send it waits from the moment the tab is lent.
  assert.deepEqual([seen, held.waiting(application)], [[["4f0c"]], ["4f0c"]]);
});

void test("Send it whose tab another application's turn takes while its note is written sends nothing, and works once it is back", async () => {
  const { workspace, application, held, sentBy, using, during, untilTold, notes } = await lines(
    (id) => id,
  );
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const other = await atWork(workspace, "Orchard Lane");
  during.write = () => {
    using.by = other;
  };
  await held.send(application, "4f0c");
  // The first press let nothing go, so its note is taken back and the form shows held.
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
  delete using.by;
  await held.send(application, "4f0c");
  assert.deepEqual(sentBy, [application, application]);
  assert.deepEqual((await notes()).slice(1), [{ kind: "heldLetGo", form: "4f0c" }]);
});

void test("a second Send it, at once or later, neither takes the tab nor notes the form again", async () => {
  const { application, held, sentBy, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  // The second press comes while the first one's note is still being written.
  await Promise.all([held.send(application, "4f0c"), held.send(application, "4f0c")]);
  // A later fill may drive the tab by now, so the old card's press leaves the tab as it is.
  await held.send(application, "4f0c");
  assert.deepEqual(sentBy, [application]);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldLetGo", form: "4f0c" },
  ]);
});

void test("a Send it that fails notes nothing let go, and a press once it can go notes it", async () => {
  const { application, held, refusing, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.tab = true;
  await assert.rejects(held.send(application, "4f0c"), /The tab could not be given/);
  refusing.writes = 1;
  await assert.rejects(held.send(application, "4f0c"), /The disk is full/);
  await held.send(application, "4f0c");
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldLetGo", form: "4f0c" },
  ]);
});

void test("an application's held forms are those its feed shows, until each ends", async () => {
  const { workspace, application, held, untilTold } = await lines((id) => id);
  const other = await atWork(workspace, "Orchard Lane");
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  assert.deepEqual(
    [held.formsOf(application), held.formsOf(other)],
    [new Set(["4f0c"]), new Set()],
  );
  // While Send it notes the form let go, the tab still holds it, so leaving work then drops it.
  const sending = held.send(application, "4f0c");
  assert.deepEqual(held.formsOf(application), new Set(["4f0c"]));
  await sending;
  // No tab holds this made-up form, so the press let nothing go, and only its end drops it.
  assert.deepEqual(held.formsOf(application), new Set(["4f0c"]));
  held.watch.ended(form("4f0c"), "sent");
  assert.deepEqual(held.formsOf(application), new Set());
});

void test("a form that replaces one on another application's line ends that one there, unsent", async () => {
  const shows: { on?: number } = {};
  const { workspace, application, held, told, untilTold, untilToldOf, notes } = await lines(
    (id) => shows.on ?? id,
  );
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const other = await atWork(workspace, "Orchard Lane");
  shows.on = other;
  held.watch.held(form("9a1b"), "4f0c");
  // The notes are written in turn, so the replaced form's end is written before the newer form's.
  await untilToldOf(other);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldEnded", form: "4f0c", sent: false },
  ]);
  assert.deepEqual(await notes(other), [{ kind: "held", form: "9a1b", site: SITE }]);
  assert.deepEqual([held.open(application), held.open(other)], [[], ["9a1b"]]);
  assert.deepEqual(told, [application, application, other]);
});

void test("a child tab routes its held form to the application bound to that tab id", async () => {
  const workspace = openWorkspace(mkdtempSync(join(runs, "held-lines-tabs-")));
  const app1 = await atWork(workspace, "Kestrel Maps");
  const app2 = await atWork(workspace, "Cedar Loom");
  const told: number[] = [];
  const handedOverTo: number[] = [];
  const telling = new EventEmitter();
  const held = heldLines({
    workspace,
    lineFor: (tabId) => (tabId === 11 ? app1 : app2),
    userOf: (tabId) => (tabId === 11 ? app1 : app2),
    toPerson: (application) => {
      handedOverTo.push(application);
    },
    sends: () => undefined,
    changed: (changed) => {
      told.push(changed);
      telling.emit("told");
    },
    failed: (error) => assert.ifError(error),
  });
  assert.equal(held.watch.takes(11), true);
  held.watch.held({ id: "child-form", tab: 11, site: SITE }, undefined);
  while (!told.includes(app1)) await once(telling, "told");
  assert.deepEqual(handedOverTo, [app1]);
  assert.deepEqual(held.open(app1), ["child-form"]);
  assert.deepEqual(held.open(app2), []);
});
