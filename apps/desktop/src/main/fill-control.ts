import type { TabOwner } from "@applycalm/browser-engine/owner";
import { startedIn } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { pauseQuestions } from "@applycalm/core/questions";
import { tabWithPerson } from "@applycalm/core/resume";
import { Effect } from "effect";
import type { Asker } from "./asker.ts";
import type { Driven, Made, Runs } from "./job-tools.ts";
import type { AnyScope, Current, JobRunOptions } from "./job-run.ts";
import type { HandoverChecks } from "./run-agent.ts";
import { jobUnderWay } from "./turn-ends.ts";
import type { Workspace } from "./workspace.ts";

export interface FillControl {
  readonly owner: "person" | "agent" | "held" | "posted";
  /** Whether only the person's Stop made the tab theirs, so nothing there waits on them. */
  readonly stopped?: boolean;
  /** Whether the guard refused what gave them the tab, which they have not used since. */
  refused?: boolean;
  answer?: () => boolean;
}

/** What the turns a request starts ask of it. */
export interface Asked extends Pick<HandoverChecks, "allowed"> {
  /** The paired phone that asks, which its place in the line keeps. */
  readonly phone?: number | undefined;
  readonly unsent: () => boolean;
  /** For a phone's Try again: whether the runs leave its turn the tab, asked before it starts. */
  readonly stands?: () => Promise<boolean>;
  /** The same by what is so now, asked again once the turn at work made way (phone-retry.ts). */
  readonly tabFree?: (() => boolean) | undefined;
}

/** `current`, standing only while `still` holds too. */
export const currentWhile = (current: Current, still: () => boolean): Current => {
  const { unsent, allowed, phone } = current;
  return Object.assign(() => still() && current(), { unsent, allowed, phone });
};

/** `current` for a request of `asker`, whose turns start only while the person allows it. */
export const askedBy = ({ still, phone }: Asker, current: Current): Current =>
  Object.assign(() => still() && current(), { unsent: current.unsent, allowed: still, phone });

/** The tab a move from the browser bar was in: the agent's first one, or that of an application. */
type MovedTab = number | "agents";

// How many times the person moved each first tab from the browser bar, in each app's runs.
const moves = new WeakMap<Pick<Runs, "driven">, Map<MovedTab, number>>();

/** The moves of the tabs a fill of `application` may take: its own and the agent's. */
const movesOf = (runs: Pick<Runs, "driven">, application: number): number => {
  const of = moves.get(runs);
  return (of?.get("agents") ?? 0) + (of?.get(application) ?? 0);
};

export function barMoved(runs: Pick<Runs, "driven">, tab: MovedTab = "agents"): void {
  const of = moves.get(runs) ?? new Map<MovedTab, number>();
  moves.set(runs, of.set(tab, (of.get(tab) ?? 0) + 1));
}

// How many of those moves came before each request was made.
const movesBefore = new WeakMap<() => boolean, number>();

/** Whether the person pressed no Send it on the forms of `application` since this was asked. */
export function unsentSince(runs: Pick<Runs, "sent" | "driven">, application: number) {
  const sends = runs.sent.get(application);
  const unsent = () => runs.sent.get(application) === sends;
  movesBefore.set(unsent, movesOf(runs, application));
  return unsent;
}

/**
 * `scope` as it is queued. A turn no request asked for counts the presses of Send it from here. A
 * fill counts the person's moves of the tab it is about to take too, since it was asked (Next 103).
 */
export function asQueued(runs: Runs, scope: AnyScope): AnyScope {
  const asked = { unsent: unsentSince(runs, scope.application), ...scope };
  if (!("fillSite" in asked)) return asked;
  const { unsent } = asked;
  const now = () => movesOf(runs, scope.application);
  const before = movesBefore.get(unsent) ?? now();
  return { ...asked, unsent: () => unsent() && now() === before };
}

// The applications whose page waits for the person, or for the rest of its fill, in each app's runs.
const waits = new WeakMap<Pick<Runs, "quitting">["quitting"], Set<number>>();

function pageWaits({ quitting }: Pick<Runs, "quitting">, application: number): void {
  const of = waits.get(quitting) ?? new Set();
  waits.set(quitting, of.add(application));
}

/** The person closed the page of `application`, so nothing there waits for them. */
export function pageLetGo({ quitting }: Pick<Runs, "quitting">, application: number): void {
  waits.get(quitting)?.delete(application);
}

/**
 * Whether no other application's turn may use the tab of `application`: a fill worked on its page,
 * the person has it, it holds a form, or someone began one there.
 */
export const holdsPage = (
  runs: Pick<Runs, "quitting" | "driven" | "options">,
  application: number,
): boolean =>
  waits.get(runs.quitting)?.has(application) === true ||
  runs.driven.has(application) ||
  runs.options.heldForms(application).size > 0 ||
  [...tabOwners.tabsOfOwner(application)].some(startedIn);

export interface FillOwner extends TabOwner {
  readonly refused: (reason: "button" | "post") => Promise<void>;
}

type Saves = Pick<Runs, "quitting"> & { readonly options: Pick<JobRunOptions, "workspace"> };

/** A press can land after the turn has left the queue. Quit still waits for its write. */
const save = (runs: Saves, application: number, change: Parameters<Workspace>[0]) =>
  jobUnderWay(runs.quitting, application, runs.options.workspace(Effect.asVoid(change)));

/**
 * Keeps on the run at work that the tab is the person's, as they get it: the notes of a form or of
 * the turn's end wait behind other writes, and the app can close before them.
 */
export function keepPersonsTab(
  runs: Saves & { readonly options: Pick<JobRunOptions, "takeFailed"> },
  application: number,
): void {
  pageWaits(runs, application);
  void save(runs, application, tabWithPerson(application)).catch(runs.options.takeFailed);
}

/**
 * Notes the run that just began for the turn of `scope`, and on the run that the tab is the
 * person's already, where they took it or pressed Send it while the turn waited to start.
 */
export async function runBegan(
  runs: Pick<Runs, "latestRun" | "options">,
  scope: { readonly application: number; readonly unsent?: () => boolean },
  made: Made,
  began: { readonly run: number; readonly over: AbortSignal },
): Promise<void> {
  const { application } = scope;
  runs.latestRun.set(application, began);
  const unsent = scope.unsent?.() ?? true;
  if (!unsent || made.owner?.owner.isPersons() === true)
    await runs.options.workspace(tabWithPerson(application));
}

export function fillOwner(runs: Runs, application: number, driven: Driven, run: number): FillOwner {
  // The page can post a form before the harness starts. A Send it or Take control before the tools
  // came up gave the person the tab, and their control stands (Next 335).
  if (!driven.owner.isPersons()) runs.control.set(application, { owner: "agent" });
  pageWaits(runs, application);
  const pause = () => save(runs, application, pauseQuestions(application, run));
  driven.pause = pause;
  const refusal = async (reason: "button" | "post") => {
    if (runs.driven.get(application) !== driven || driven.pause !== pause) return;
    // A new window reports the post before its form is held. At the tab limit it never opens.
    if (reason === "post") {
      if (runs.control.get(application)?.owner === "agent")
        runs.control.set(application, { owner: "posted", refused: true });
      return;
    }
    runs.control.set(application, { owner: "person", refused: true });
    await pause();
  };
  return {
    ...driven.owner,
    refused: async (reason) => {
      driven.owner.toPerson();
      // The run keeps whose tab it is before it ends, as the app can close in between.
      await Promise.all([refusal(reason), save(runs, application, tabWithPerson(application))]);
    },
  };
}

/** The person used the page of `application`, so they know that they have it. */
export function pageUsed(runs: Pick<Runs, "control">, application: number): void {
  // Changed in place, as a request that began before stands only while this is the same.
  const control = runs.control.get(application);
  if (control?.refused === true) control.refused = false;
}

export function formHeld(runs: Runs, application: number) {
  // The page stays its application's as the person sends that form, or types it again.
  pageWaits(runs, application);
  // An idle tab can post again while an earlier answer is still saving.
  if (runs.control.get(application)?.owner !== "person")
    runs.control.set(application, { owner: "held" });
}

// A fresh answer can release a held form. An answer already queued when the form arrived cannot,
// nor one given before the person sent it (Next 335).
export function answeredAtWork(runs: Runs, application: number, current: Current) {
  const control = runs.control.get(application);
  if (control?.owner === "held") control.answer = () => current() && current.unsent();
}

export function freeFor(runs: Runs, scope: AnyScope, handBack?: Driven) {
  const { application } = scope;
  if (runs.working.has(application)) return false;
  const watch = runs.driven.get(application);
  if (watch?.run === "waiting" && watch !== handBack) return false;
  const owner = runs.control.get(application)?.owner;
  if (watch?.run === "continuing" && owner !== "held") return false;
  return !!handBack || !("fillSite" in scope) || (owner !== "person" && owner !== "posted");
}
