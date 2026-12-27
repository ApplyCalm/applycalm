// The acts of a turn that looks for jobs, of which the guard lets through one: the press that shows
// more of the list (guard/more.ts, ARCHITECTURE §4.4). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, Page } from "playwright-core";
import { talksBySocket } from "./agent-press.ts";
import type { Seen } from "./elements.ts";
import { addressOf } from "./frame-site.ts";
import { type Act, pressedByBrowser } from "./guard/act.ts";
import { decideMore, type MoreContext, type MoreControl, type MoreRefusal } from "./guard/more.ts";
import { onConfirmedSite } from "./guard/site.ts";
import { controlOfRef } from "./labelled-control.ts";
import { withElement } from "./links.ts";
import { moreOnPage } from "./more-page.ts";
import { LOAD_LIMIT_MS, type NavigateResult, navigateWithin } from "./navigate.ts";
import { PersonsTab } from "./owner.ts";
import { postsRefused, workerStopped } from "./posts.ts";
import { agentMoves } from "./presses.ts";
import { reachedFrom } from "./reach.ts";
import type { PageReader } from "./snapshot.ts";
import { pressOver, pressStep } from "./step.ts";
import { stillNamed } from "./still-named.ts";

/** What the app gives a turn that looks for jobs. Nothing here comes from the agent or the page. */
export interface MoreScope {
  /** The addresses of the sites whose list the person asked the agent to read. */
  readonly sites: readonly string[];
  /** How many controls the turn may press or open at most. The guard stops at 40 by itself. */
  readonly most: number;
  /** The end of the turn, after which nothing is pressed. */
  readonly ended: AbortSignal;
  /** Throws `PersonsTab` once the person has the tab. */
  readonly mayDrive?: () => void;
  /** Aborted once the person takes the tab. */
  readonly taken?: AbortSignal | undefined;
}

export type MoreResult =
  /** The control was pressed or its page opened. The next read shows what came of it. */
  | { readonly acted: true }
  | { readonly refused: MoreRefusal | "not_read" | "page_box" | "persons_tab" }
  | Extract<NavigateResult, { readonly refused: unknown }>
  /**
   * The press is the person's. `pagePosted`: the agent pressed, and what the page then sent waits
   * for them. `site_not_confirmed`: the tab is, or went, off the sites they asked the agent to read.
   */
  | { readonly handoff: "button_needs_human"; readonly pagePosted?: true }
  | { readonly handoff: "site_not_confirmed" }
  /** Why the press or the load did not happen, in Playwright's or Chromium's words. */
  | { readonly failed: string };

const ACTED: MoreResult = { acted: true };
const NEEDS_HUMAN: MoreResult = { handoff: "button_needs_human" };
const POSTED: MoreResult = { handoff: "button_needs_human", pagePosted: true };
const OFF_SITE: MoreResult = { handoff: "site_not_confirmed" };
// How long a press waits for its control to show and to take a press.
const PRESS_MS = 5000;

/** The turn at work, and how many times it pressed. */
interface Turn {
  readonly reader: PageReader;
  readonly sites: readonly string[];
  readonly stillAtWork: () => void;
  readonly stops: AbortSignal;
  readonly most: number;
  pressed: number;
}

interface OnControl {
  readonly turn: Turn;
  readonly act: Extract<Act, { readonly kind: "click" }>;
  readonly tab: Page;
  readonly page: WebContents;
  readonly seen: Seen;
}

/** What the guard says of the control as the page shows it now, and the control. */
async function judged(element: ElementHandle, { turn, act, tab, page, seen }: OnControl) {
  const frame = await element.ownerFrame();
  if (frame === null) return undefined;
  const read = await controlOfRef(tab, act.ref, element, seen);
  const around = await moreOnPage(element);
  // A link of a frame would take the whole tab along.
  const leadsTo = frame.parentFrame() === null ? turn.reader.links().get(act.ref) : undefined;
  const control: MoreControl = {
    ...read,
    ...around,
    inForm: read.inForm || around.inForm,
    ...(leadsTo === undefined ? {} : { leadsTo }),
  };
  const context: MoreContext = {
    page: await addressOf(frame),
    sites: turn.sites,
    bySocket: [page, ...reachedFrom(page)].some(talksBySocket),
    pressed: turn.pressed,
    most: turn.most,
  };
  return { control, decision: decideMore(act, control, context) };
}

/** Presses the control when the guard lets it, or gives the address of a link to open. */
async function pressMore(
  element: ElementHandle,
  on: OnControl,
  ready = false,
): Promise<MoreResult | { readonly opens: string }> {
  const { turn, tab, page, act, seen } = on;
  const now = await judged(element, on);
  if (now === undefined) return { refused: "unknown_element" };
  const { control, decision } = now;
  if (decision.verdict === "refuse") return { refused: decision.reason };
  if (decision.verdict === "handoff") return { handoff: decision.reason };
  turn.stillAtWork();
  if (decision.verdict === "open") {
    turn.pressed += 1;
    return { opens: decision.address };
  }
  // Playwright waits until a press would reach the control. The guard then judges it once more.
  if (!ready) {
    await element.hover({ trial: true, timeout: PRESS_MS, signal: turn.stops });
    return pressMore(element, on, true);
  }
  if (!(await stillNamed(tab, act.ref, seen))) return { refused: "unknown_element" };
  turn.stillAtWork();
  turn.pressed += 1;
  const working = { ended: turn.stops, stillAtWork: turn.stillAtWork };
  const pressed = await pressStep(element, pressedByBrowser(control), page, working);
  return pressed ? ACTED : NEEDS_HUMAN;
}

/** What `cause`, which stopped a press or a load, answers, once the turn still is at work. */
function failedMore(cause: unknown, { stillAtWork }: Turn): MoreResult {
  try {
    stillAtWork();
  } catch (stopped) {
    if (stopped instanceof PersonsTab) return { refused: "persons_tab" };
    throw stopped;
  }
  if (cause instanceof PersonsTab) return { refused: "persons_tab" };
  if (!(cause instanceof Error)) throw cause;
  return { failed: (cause.message.split("\n")[0] ?? "").replace(/^[\w.]+: /, "") };
}

/** Opens `address`, where the link `ref` of the latest read leads, as every link is opened. */
async function openMore(turn: Turn, page: WebContents, ref: string, address: string) {
  const mayMove = () => {
    turn.stillAtWork();
    // A read since may have given the ref to another link.
    if (turn.reader.links().get(ref) !== address)
      throw new Error("The page changed before its link opened.");
  };
  const move = navigateWithin(LOAD_LIMIT_MS, { mayMove, stops: turn.stops });
  const moved = await move(page, turn.reader, address, { kind: "snapshot-link", ref });
  if (!("opened" in moved)) return moved;
  return onConfirmedSite(moved.opened.address, turn.sites) ? ACTED : OFF_SITE;
}

/** Takes `act` on the latest read of the tab, and opens the link it names once the read is over. */
async function takeMore(turn: Turn, act: OnControl["act"]): Promise<MoreResult> {
  const { reader } = turn;
  const done = await reader.inRead(async (tab, all, page) => {
    await pressOver(page, { ended: turn.stops, stillAtWork: turn.stillAtWork });
    const seen = all.get(act.ref);
    if (seen === undefined) return { page, answer: { refused: "unknown_element" } as const };
    const posted = postsRefused(page);
    const on = { turn, act, tab, page, seen };
    const lookup = await agentMoves(() =>
      withElement(tab, act.ref, (element) =>
        pressMore(element, on).catch((cause: unknown) => failedMore(cause, turn)),
      ),
    );
    if (lookup.gone) return { page, answer: { refused: "unknown_element" } as const };
    const answer = lookup.value;
    if ("handoff" in answer || "opens" in answer) return { page, answer };
    // What the page sent is held, also when it kept the press from ending well.
    const sent = workerStopped(page) || postsRefused(page) !== posted;
    if (sent) return { page, answer: POSTED };
    const left = "acted" in answer && !onConfirmedSite(page.getURL(), turn.sites);
    return { page, answer: left ? OFF_SITE : answer };
  });
  if (done === undefined) return { refused: reader.boxWaits() ? "page_box" : "not_read" };
  const { page, answer } = done;
  return "opens" in answer ? openMore(turn, page, act.ref, answer.opens) : answer;
}

/**
 * The one way a turn that looks for jobs acts on the page `reader` reads. It takes any act the agent
 * asks for and refuses each but the press that shows more of the list. Make it once a turn, as it
 * counts the presses, and give such a turn no other act and no move between pages.
 */
export function actsForMore(
  reader: PageReader,
  { sites, most, ended, mayDrive, taken }: MoreScope,
): (act: Act) => Promise<MoreResult> {
  const stillAtWork = () => {
    if (ended.aborted) throw new Error("The turn has ended.");
    mayDrive?.();
  };
  const stops = AbortSignal.any([ended, ...(taken === undefined ? [] : [taken])]);
  const turn: Turn = { reader, sites, most, stops, stillAtWork, pressed: 0 };
  return async (act) => {
    if (act.kind !== "click") return { refused: "only_shows_more" };
    return takeMore(turn, act).catch((cause: unknown) => failedMore(cause, turn));
  };
}
