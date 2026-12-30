// Hand back gives the agent the tab before the workspace has a run for it (ARCHITECTURE §4.3), or
// puts the application in the line while it has to wait for others (T3_FEATURES §2).
import { dropForms } from "@applycalm/browser-engine/held";
import { domainsOf } from "@applycalm/browser-engine/reach";
import { handedTo } from "@applycalm/browser-engine/page-owners";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import { changeStatus } from "@applycalm/core/runs";
import type { WebContents } from "electron";
import { type Asked, currentWhile } from "./fill-control.ts";
import type { JobLine } from "./job-line.ts";
import { goOn, type NextTurns } from "./job-next.ts";
import type { Current } from "./job-run.ts";
import type { AfterSend } from "./after-send.ts";
import {
  cancelWaiting,
  type Driven,
  refresh,
  type Runs,
  stopDriving,
  watchFill,
} from "./job-tools.ts";

export type Ready = () => Promise<
  { link: string | null; current: Current; afterSend?: AfterSend | undefined } | undefined
>;

/** What Hand back starts its turn with, and the line it joins while another turn is at work. */
export interface HandsBack {
  readonly unlessAtWork: (current: Current, driven: Driven) => NextTurns;
  readonly line?: Pick<JobLine, "full" | "up" | "unusedSince" | "holds" | "waits">;
  /**
   * Starts the turn of an application whose page the person gave back before, while `unused` says
   * they left that page alone since. A phone `by` which they did has to be allowed still.
   */
  readonly start?: (
    application: number,
    unused: () => boolean,
    by: Pick<Asked, "allowed" | "phone"> & Pick<NonNullable<NextTurns["asks"]>, "afterSend">,
  ) => Promise<void>;
}

// The application each page was given back for while its turn waits, as long as it shows. A page
// the site leads to meanwhile is one the person never saw as they gave the tab back.
const givenLater = new WeakMap<WebContents, number>();
/** The pages whose next move is awaited already, as a person may give one back again and again. */
const awaited = new WeakSet<WebContents>();

/** The person's presses in `page` before Hand back count no more. Its turn may read it later. */
function givesLater(page: WebContents, application: number): void {
  personHandsBack(page);
  givenLater.set(page, application);
  if (awaited.has(page)) return;
  awaited.add(page);
  page.once("did-navigate", () => {
    awaited.delete(page);
    givenLater.delete(page);
  });
}

/** Makes `page` the application's to read if it still shows what the person gave back before. */
function gaveEarlier(page: WebContents | undefined, application: number): void {
  if (page === undefined) return;
  if (givenLater.get(page) === application) handedTo(page, application);
  givenLater.delete(page);
}

/**
 * The person's presses in `page` before Hand back count no more, and its turn may read it. The call
 * this gives back leaves it as `givesLater` does, for a turn that has to wait after all.
 */
function givesNow(page: WebContents, application: number): () => void {
  givesLater(page, application);
  return handedTo(page, application);
}

/** The page the person gives back now, which with one tab for all is its page. */
const givenNow = ({ options: { kept, tab } }: Runs, application: number) =>
  kept === undefined ? tab(application) : kept.given(application);

// Every form still held is dropped at once (ARCHITECTURE §4.4). The other applications' forms wait
// in tabs of their own.
const dropsForms = ({ options }: Runs, application: number) =>
  dropForms(options.heldForms(application));

/** With one tab for all, whether another application's turn has it. */
const othersDrive = (runs: Runs) =>
  [...runs.driven.values()].some((other) => !other.owner.isPersons());

/**
 * A Hand back that starts nothing leaves the application waiting on the person, as it did before.
 * One they stopped or moved has no request, and stays as that left it.
 */
async function waitsAgain(runs: Runs, application: number, line: HandsBack["line"]): Promise<void> {
  const { quitting, working, driven, going, options } = runs;
  if (quitting.now || quitting.deleted.has(application) || line?.waits(application)) return;
  if (working.has(application) || driven.has(application) || going.goingOn(application)) return;
  await options.workspace(changeStatus(application, "needs_you", ["in_progress"]));
  refresh(options, application);
}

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
  const given = runs.options.kept?.given(application);
  // Known at once, so the press itself decides whether the agent may read that page from now on.
  const site = given && domainsOf(given)[0];
  if (line === undefined || start === undefined || !line.full(application, site)) {
    // The place is its own until its turns are over, so none asked for meanwhile takes it.
    const over = line?.holds(application, site);
    let turns: Promise<void> | undefined;
    let stands = false;
    const asked: Ready = async () => {
      const request = await ready();
      stands = request !== undefined;
      return request;
    };
    try {
      turns = (await handedBackTurns(runs, application, asked, hands))?.turns;
      if (turns === undefined && stands) await waitsAgain(runs, application, line);
    } finally {
      if (turns === undefined) over?.();
      else void turns.finally(over);
    }
    return;
  }
  if (given !== undefined) givesLater(given, application);
  dropsForms(runs, application);
  const unused = line.unusedSince(application);
  const before = runs.latestRun.get(application);
  const request = await ready();
  const stands = request && currentWhile(request.current, unused);
  if (request && stands?.() === true) {
    const { allowed, phone } = request.current;
    const by = { allowed, phone, afterSend: request.afterSend };
    const asks = { front: true, handedBack: true, stands, ...by };
    await line.up(application, asks, async () => {
      if (stands()) await start(application, unused, by);
    });
  }
  // The line can come free meanwhile, and a turn that ran leaves the application as it ended.
  if (request && runs.latestRun.get(application) === before)
    await waitsAgain(runs, application, line);
}

/**
 * Watches the tab for input from Hand back until the turn it starts takes over or falls through,
 * and answers with its turns, once they are asked for. With `gaveBack`, the Hand back came before,
 * for the page of then, and the tab may show another page now, which nobody gave the agent.
 */
export async function handedBackTurns(
  runs: Runs,
  application: number,
  ready: Ready,
  { unlessAtWork, gaveBack = false }: Pick<HandsBack, "unlessAtWork"> & { gaveBack?: boolean },
): Promise<{ readonly turns: Promise<void> } | undefined> {
  if (runs.options.kept === undefined && othersDrive(runs)) return undefined;
  // Asked before the turn takes a tab, whose page the person may never have seen here.
  const given = gaveBack ? undefined : givenNow(runs, application);
  const driven = watchFill(runs, application);
  let takesBack: (() => void) | undefined;
  const release = () => {
    // One that waits keeps what the person gave, until the page moves on.
    if (given !== undefined && !waits) givenLater.delete(given);
    if (runs.driven.get(application) !== driven) return;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  };
  let queuedFill = false;
  let waits = false;
  try {
    if (gaveBack) gaveEarlier(driven.page, application);
    else if (given !== undefined) takesBack = givesNow(given, application);
    dropsForms(runs, application);
    const request = await ready();
    if (!request || driven.stopped) return undefined;
    const current = currentWhile(request.current, () => runs.driven.get(application) === driven);
    if (!current()) return undefined;
    queuedFill = true;
    const next = unlessAtWork(current, driven);
    // Its form can be on a website another agent works on, though the page given is on none.
    const joined = () => {
      waits = true;
      takesBack?.();
    };
    const asks = {
      ...next.asks,
      handedBack: true,
      stands: request.current,
      joined,
      afterSend: request.afterSend,
    };
    const turns = goOn({ ...next, asks }, application, request.link, true).finally(release);
    return { turns };
  } finally {
    if (!queuedFill) release();
  }
}
