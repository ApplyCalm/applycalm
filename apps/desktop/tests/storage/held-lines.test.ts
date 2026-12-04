// The lines of the forms the guard held, kept on the application whose turn uses the tab
// (ARCHITECTURE §4.4), on a real workspace file. Send it needs a form a tab really holds, so
// held.e2e.ts and held-line.e2e.ts send one.
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { heldLines } from "../../src/main/held-lines.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Each test's database, in a folder of the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const form = (id: string) => ({ id, tab: 3, site: SITE });

/** Held lines on a new workspace, with one application at work, for which `line` says a line shows. */
async function lines(line: (application: number) => number | undefined) {
  const workspace = openWorkspace(mkdtempSync(join(runs, "held-lines-")));
  const application = await workspace(
    addApplication({
      company: "Kestrel Maps",
      roleTitle: "Frontend Engineer, Maps",
      location: null,
      sourceUrl: "https://kestrelmaps.example/careers/frontend-maps",
      status: "in_progress",
    }),
  );
  await workspace(startRun(application, "codex"));
  const told: number[] = [];
  const telling = new EventEmitter();
  const given = { times: 0 };
  const held = heldLines({
    workspace,
    lineFor: () => line(application),
    toPerson: () => {
      given.times += 1;
    },
    changed: (changed) => {
      told.push(changed);
      telling.emit("told");
    },
  });
  /** Waits until the page was told of `count` changes in all. */
  const untilTold = async (count: number) => {
    while (told.length < count) await once(telling, "told");
  };
  const notes = async () =>
    (await workspace(runsOf(application))).flatMap((run) =>
      run.events.map(({ at: _at, ...event }) => event),
    );
  return { application, held, told, given, untilTold, notes };
}

void test("a form held while a line can show it is noted, gives the person the tab, and is open until it ends", async () => {
  const { application, held, told, given, untilTold, notes } = await lines((id) => id);
  assert.equal(held.watch.takes(), true);
  held.watch.held(form("4f0c"), undefined);
  assert.equal(given.times, 1, "the tab is the person's at once");
  await untilTold(1);
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
  assert.deepEqual(held.open(application), ["4f0c"]);
  held.watch.ended(form("4f0c"), true);
  await untilTold(2);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldEnded", form: "4f0c", sent: true },
  ]);
  assert.deepEqual(held.open(application), []);
  assert.deepEqual(told, [application, application]);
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
  held.watch.ended(form("4f0c"), false);
  await untilTold(2);
  assert.deepEqual(await notes(), [
    { kind: "held", form: "4f0c", site: SITE },
    { kind: "heldEnded", form: "4f0c", sent: false },
  ]);
  assert.deepEqual(held.open(application), []);
});

void test("Send it on a form no line shows sends nothing and tells the page again", async () => {
  const { application, held, told } = await lines((id) => id);
  held.send(application, "c3d4");
  assert.deepEqual(told, [application]);
});
