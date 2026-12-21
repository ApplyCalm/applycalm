// The held lines of a new workspace, with one application at work, for the tests of
// held-lines.ts (ARCHITECTURE §4.4).
import { EventEmitter, once } from "node:events";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { heldLines } from "../../src/main/held-lines.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

export const runs = testFolder("held-lines");

// Made-up data only (AGENTS.md, rule 8).
export const SITE = "apply.workable.example";
export const form = (id: string) => ({ id, tab: 3, site: SITE });
export const heldNote = (id: string) => ({ kind: "held", form: id, site: SITE });

/** A new application at work, with a run unless `run` is false, in `workspace`. */
export async function atWork(
  workspace: ReturnType<typeof openWorkspace>,
  company: string,
  run = true,
) {
  const application = await workspace(
    addApplication({
      company,
      roleTitle: "Frontend Engineer, Maps",
      location: null,
      sourceUrl: "https://kestrelmaps.example/careers/frontend-maps",
      status: "in_progress",
    }),
  );
  if (run) await workspace(startRun(application, "codex"));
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
export async function lines(line: (application: number) => number | undefined) {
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

/** What a read of the job finds of `application`'s held forms: open, waiting and noted. */
export const readOf = (lined: Awaited<ReturnType<typeof lines>>) =>
  lined.held.betweenNotes(async () => [
    lined.held.open(lined.application),
    lined.held.waiting(lined.application),
    await lined.notes(),
  ]);
