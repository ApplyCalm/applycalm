// The line of one start of the app and three made-up applications, for the tests of the line. The
// turns are stand-ins that keep a run as a real one does.
import { setImmediate } from "node:timers/promises";
import { addApplication } from "@applycalm/core/applications";
import { endRun, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type JobLine, jobLine } from "../../src/main/job-line.ts";
import type { Asks } from "../../src/main/job-next.ts";
import type { LineOptions } from "../../src/main/line-entries.ts";
import type { Workspace } from "../../src/main/workspace.ts";

export const LIMIT = { timeout: 20_000 };

export const job = (workspace: Workspace, name: string) =>
  workspace(
    addApplication({
      company: name,
      roleTitle: "Map designer",
      location: null,
      sourceUrl: `https://${name.toLowerCase()}.example/jobs/1`,
      status: "in_progress",
    }),
  );

interface Turn {
  readonly application: number;
  readonly end: () => void;
}

/** The line of one start of the app, whose turns work until the test ends them. */
export function lineOf(workspace: Workspace, change: Partial<LineOptions> = {}) {
  const started: Turn[] = [];
  const failures: unknown[] = [];
  const refused: number[] = [];
  const full = new Set<number>();
  const quitting = { now: false, deleted: new Set<number>() };
  /** How many may be at work, which a test raises for one to start beside another. */
  const places = { now: 1 };
  const turn = async (application: number) => {
    const run = await workspace(startRun(application, "codex"));
    const over = Promise.withResolvers<void>();
    started.push({ application, end: over.resolve });
    await over.promise;
    await workspace(endRun(run, "ended"));
  };
  const line = jobLine({
    workspace,
    places: () => places.now,
    // Six pages wait, that of the one at work among them.
    kept: {
      room: (application) => !full.has(application),
      waiting: (running) => (running.length === 0 ? 6 : 5),
      holders: () => [41, 42],
    },
    changed: () => undefined,
    failed: (error) => failures.push(error),
    quitting,
    latestRun: (application) => started.findLast((one) => one.application === application),
    start: ({ application }) => turn(application),
    refused: async (application) => void refused.push(application),
    ...change,
  });
  const ask = (application: number, asks: Asks = {}) =>
    line.up(application, asks, () => turn(application));
  /** Waits until `count` turns started, and answers with the last of them. */
  const nth = async (count: number, signal: AbortSignal): Promise<Turn> => {
    const last = started[count - 1];
    if (last !== undefined) return last;
    signal.throwIfAborted();
    await setImmediate();
    return nth(count, signal);
  };
  return { line, started, failures, refused, full, quitting, places, ask, nth };
}

/** What happens right after the line is read next, before its reader hears of it. */
export interface Then {
  press?: (() => void | Promise<void>) | undefined;
  /** What happens as the workspace is asked for the next thing after that read. */
  save?: (() => void | Promise<void>) | undefined;
}

/** Those whose line was read, with nothing asked of the workspace since. */
const reads = new WeakSet<Then>();

/** `workspace`, which runs what `then` holds, once, right after the line is read. */
export const pressing =
  (workspace: Workspace, then: Then): Workspace =>
  async (effect) => {
    if (reads.delete(then) && then.save !== undefined) {
      const { save } = then;
      then.save = undefined;
      await save();
    }
    const read = await workspace(effect);
    if (Object.is(effect, waitingLine)) {
      const { press } = then;
      then.press = undefined;
      await press?.();
      reads.add(then);
    }
    return read;
  };

export const order = async (line: JobLine) =>
  (await line.view()).entries.map(({ application }) => Number(application));

/** Three applications of made-up companies. */
export const three = async (workspace: Workspace) =>
  [
    await job(workspace, "Kestrel"),
    await job(workspace, "Orchard"),
    await job(workspace, "Tidewater"),
  ] as const;
