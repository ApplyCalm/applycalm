// Hand back gives the agent the tab before the workspace has a run for it (ARCHITECTURE §4.3), or
// puts the application in the line while the agent works on another one (T3_FEATURES §2).
import { dropForms } from "@applycalm/browser-engine/held";
import { handedTo } from "@applycalm/browser-engine/page-owners";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import type { WebContents } from "electron";
import { currentWhile } from "./fill-control.ts";
import type { JobLine } from "./job-line.ts";
import { goOn, type NextTurns } from "./job-next.ts";
import type { Current, JobRuns } from "./job-run.ts";
import { cancelWaiting, type Driven, type Runs, stopDriving, watchFill } from "./job-tools.ts";

type Ready = Parameters<JobRuns["handBack"]>[1];

/** What Hand back starts its turn with, and the line it joins while another turn is at work. */
export interface HandsBack {
  readonly unlessAtWork: (current: Current, driven: Driven) => NextTurns;
  readonly line?: Pick<JobLine, "full" | "up" | "unusedSince">;
  /** Starts the turn of an application whose page the person gave back before. */
  readonly start?: (application: number) => Promise<void>;
}

/**
 * The person's presses in `page` before Hand back count no more, and every form still held is
 * dropped at once (ARCHITECTURE §4.4).
 */
function givenBack(runs: Runs, application: number, page: WebContents | undefined): void {
  if (page !== undefined) {
    personHandsBack(page);
    handedTo(page, application);
  }
  // The other applications' forms wait in tabs of their own.
  dropForms(runs.options.heldForms(application));
}

const othersDrive = (runs: Runs) =>
  [...runs.driven.values()].some((other) => !other.owner.isPersons());

/** The person's Hand back of `application`, whose turn starts at once or waits in the line. */
export async function watchHandBack(
  runs: Runs,
  application: number,
  ready: Ready,
  hands: HandsBack,
): Promise<void> {
  if (runs.driven.get(application)?.stopped) cancelWaiting(runs, application);
  if (runs.working.has(application) || runs.driven.has(application)) return;
  const { line, start } = hands;
  if (line === undefined || start === undefined || !(line.full(application) || othersDrive(runs))) {
    await handedBackTurns(runs, application, ready, hands);
    return;
  }
  givenBack(runs, application, runs.options.kept?.pageOf(application));
  const unused = line.unusedSince(application);
  const request = await ready();
  if (!request) return;
  const stands = currentWhile(request.current, unused);
  if (!stands()) return;
  const asks = { front: true, handedBack: true, stands };
  await line.up(application, asks, async () => {
    if (stands()) await start(application);
  });
}

/**
 * Watches the tab for input from Hand back until the turn it starts takes over or falls through,
 * and answers with its turns, once they are asked for. With `gaveBack`, the Hand back came before,
 * for the page of then, and the tab may show another page now that nobody gave the agent.
 */
export async function handedBackTurns(
  runs: Runs,
  application: number,
  ready: Ready,
  { unlessAtWork, gaveBack = false }: Pick<HandsBack, "unlessAtWork"> & { gaveBack?: boolean },
): Promise<{ readonly turns: Promise<void> } | undefined> {
  if (othersDrive(runs)) return undefined;
  const driven = watchFill(runs, application);
  const release = () => {
    if (runs.driven.get(application) !== driven) return;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  };
  let queuedFill = false;
  try {
    givenBack(runs, application, gaveBack ? undefined : runs.options.tab());
    const request = await ready();
    if (!request || driven.stopped) return undefined;
    const current = currentWhile(request.current, () => runs.driven.get(application) === driven);
    if (!current()) return undefined;
    queuedFill = true;
    const next = unlessAtWork(current, driven);
    const asks = { ...next.asks, handedBack: true, stands: request.current };
    const turns = goOn({ ...next, asks }, application, request.link, true).finally(release);
    return { turns };
  } finally {
    if (!queuedFill) release();
  }
}
