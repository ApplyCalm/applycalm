// A desk with the desktop notifications of a real workspace, whose banners and clock a test keeps.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import type { PagesHand } from "@applycalm/core/attention";
import { askSite, proposeRoute, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { ManagedRuntime } from "effect";
import { type NoticeOptions, notices, type Told } from "../../src/main/notices.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { NoticeMode } from "../../src/shared/settings.ts";

// Made-up data only (AGENTS.md, rule 8).
export const job = (slug: string) =>
  addApplication({
    company: null,
    roleTitle: null,
    location: null,
    sourceUrl: `https://orchard-lane.example/jobs/${slug}`,
    status: "in_progress",
  });
export const HOST = "apply.orchard-lane.example";

const stateOf = () => ({
  mode: "banner" as NoticeMode,
  inFront: false,
  beeps: 0,
  told: [] as Told[],
  /** How many applications each notification about several says, and whether it makes a sound. */
  severals: [] as [many: number, sound: boolean][],
  closed: [] as (number | "several")[],
  opened: [] as (number | undefined)[],
  /** The times in which others share a notification, which `together` ends. */
  shared: [] as (() => void)[],
  woken: [] as number[],
  failures: [] as unknown[],
  /** How many reads of the workspace go well before the next `broken` ones fail. */
  fine: 0,
  broken: 0,
  waiting: [] as (() => Promise<void>)[],
  /** The applications with a turn under way. */
  busy: new Set<number>(),
  /** How the person came to a page they have, as the app knows it. */
  page: undefined as PagesHand | undefined,
  moments: [] as (() => void)[],
  presses: new Map<number | "several", () => void>(),
});

/** Keeps each notification and its press, as the system would. */
const bannersIn = (
  state: ReturnType<typeof stateOf>,
): Pick<NoticeOptions, "banner" | "several"> => ({
  banner: (told, press) => {
    state.told.push(told);
    state.presses.set(told.application, press);
    return { close: () => state.closed.push(told.application) };
  },
  several: (many, sound, press) => {
    state.severals.push([many, sound]);
    state.presses.set("several", press);
    return { close: () => state.closed.push("several") };
  },
});

export type Desk = ReturnType<typeof deskOf>;

/** The desks of one test file, each with a workspace of its own in `folder`. */
export const desksIn =
  (folder: string) =>
  async (name: string, body: (at: Desk) => Promise<void>): Promise<void> => {
    const at = join(folder, name);
    mkdirSync(at);
    const runtime = ManagedRuntime.make(storageLayer(at));
    try {
      await body(deskOf((effect) => runtime.runPromise(effect)));
    } finally {
      await runtime.dispose();
    }
  };

export function deskOf(workspace: Workspace) {
  const state = stateOf();
  const failing: Workspace = async (effect) => {
    if (state.broken === 0) return workspace(effect);
    if (state.fine > 0) {
      state.fine -= 1;
      return workspace(effect);
    }
    state.broken -= 1;
    throw new Error("The workspace is busy");
  };
  const changes: Promise<void>[] = [];
  const kept = notices({
    workspace: failing,
    waits: waitsNow({
      workspace: failing,
      busy: (application) => state.busy.has(application),
      page: () => state.page,
      later: (then) => state.moments.push(then),
      changed: (application) => changes.push(kept.changed(application)),
    }),
    mode: () => state.mode,
    inFront: () => state.inFront,
    ...bannersIn(state),
    beep: () => {
      state.beeps += 1;
    },
    open: (application) => state.opened.push(application),
    woke: (application) => state.woken.push(application),
    failed: (error) => state.failures.push(error),
    later: (then) => state.waiting.push(then),
    together: (then) => state.shared.push(then),
  });
  /** The moment a failed check waits has passed. */
  const again = () => Promise.all(state.waiting.splice(0).map((then) => then()));
  /** The moment a next step has to stand still for has passed. */
  const moment = () => {
    for (const then of state.moments.splice(0)) then();
    return Promise.all(changes.splice(0));
  };
  /** The time in which others share the last notification is over. */
  const together = async () => {
    for (const then of state.shared.splice(0)) then();
    // One step at a time, so what it set off is over once this look at no application is.
    await kept.changed(0);
  };
  const press = (id: number | "several") => state.presses.get(id)?.();
  return { state, kept, workspace, again, moment, together, press };
}

/** An application whose site card waits on the person. */
export async function asksSite(
  { workspace }: Desk,
  slug: string,
  kind: "employer_site" | "board_form" = "employer_site",
) {
  const application = await workspace(job(slug));
  const run = await workspace(startRun(application, "codex"));
  const url = `https://${HOST}/${slug}`;
  await workspace(proposeRoute(run, { kind, url, evidence: "The posting leads there." }));
  await workspace(askSite(run, HOST));
  return { application, run };
}
