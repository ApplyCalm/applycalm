// The acts of a turn that looks for jobs, of which the guard lets through one: the press that shows
// more of the list (guard/more.ts, ARCHITECTURE §4.4). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle, Frame, Page } from "playwright-core";
import { talksBySocket } from "./agent-press.ts";
import { boxCame } from "./boxes.ts";
import { drawnAtFile } from "./drawn-file.ts";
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

type MoreAnswer =
  /** The control was pressed or its page opened. The next read shows what came of it. */
  | { readonly acted: true }
  | { readonly refused: MoreRefusal | "not_read" | "page_box" | "persons_tab" }
  | Extract<NavigateResult, { readonly refused: unknown }>
  /**
   * The press is the person's. `pagePosted`: the page tried to send something for the agent's press.
   * It waits on a line for their Send it, or was stopped, and then they press the control themselves.
   * `site_not_confirmed`: the tab is, or went, off the sites they asked the agent to read.
   */
  | { readonly handoff: "button_needs_human"; readonly pagePosted?: true }
  | { readonly handoff: "site_not_confirmed" }
  /** Why the press or the load did not happen, in Playwright's or Chromium's words. */
  | { readonly failed: string };

/** What came of an act, and whether the page opened a box that no act told of yet (§4.3). */
export type MoreResult = MoreAnswer & { readonly openedBox?: true };

const ACTED: MoreAnswer = { acted: true };
const NEEDS_HUMAN: MoreAnswer = { handoff: "button_needs_human" };
const POSTED: MoreAnswer = { handoff: "button_needs_human", pagePosted: true };
const OFF_SITE: MoreAnswer = { handoff: "site_not_confirmed" };
// How long a press waits for its control to show and to take a press.
const PRESS_MS = 5000;
// How long a page has to say which site the control's frame shows after a press.
const SITE_MS = 1000;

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
  /** How many sends of the page were stopped before the act. */
  readonly posted: number;
}

/** Whether `page`, or one its scripts reach, has a socket open that could carry anything unseen. */
const talks = (page: WebContents): boolean => [page, ...reachedFrom(page)].some(talksBySocket);

/** What an act came to within the read, on the tab's page. */
interface Done {
  readonly page: WebContents;
  readonly answer: MoreAnswer | { readonly opens: string };
}

/**
 * What the guard says of the control as the page shows it now, and the control. It is judged first by
 * what can be read with the page where it is. Reading what is drawn in its place scrolls to it, so
 * only a control that passes is scrolled to, and only while the tab is the agent's.
 */
async function judged(element: ElementHandle, frame: Frame, on: OnControl) {
  const { turn, act, tab, page, seen } = on;
  turn.stillAtWork();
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
    tab: page.getURL(),
    sites: turn.sites,
    bySocket: talks(page),
    pressed: turn.pressed,
    most: turn.most,
  };
  const first = decideMore(act, control, context);
  if (first.verdict === "refuse" || first.verdict === "handoff")
    return { control, decision: first };
  const drawn = await drawnAtFile(element, { strict: true, mayMove: turn.stillAtWork });
  const unread = around.shows === "unread" || drawn === "unread";
  const shows = unread ? "unread" : [...around.shows, ...drawn];
  return { control, decision: decideMore(act, { ...control, shows }, context) };
}

/** Presses the control when the guard lets it, or gives the address of a link to open. */
async function pressMore(
  element: ElementHandle,
  on: OnControl,
  ready = false,
): Promise<MoreAnswer | { readonly opens: string }> {
  const { turn, tab, page, act, seen } = on;
  const frame = await element.ownerFrame();
  if (frame === null) return { refused: "unknown_element" };
  const { control, decision } = await judged(element, frame, on);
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
  // One may have opened since the control was read.
  if (talks(page)) return NEEDS_HUMAN;
  turn.pressed += 1;
  const working = { ended: turn.stops, stillAtWork: turn.stillAtWork };
  const pressed = await pressStep(element, pressedByBrowser(control), page, working);
  if (!pressed) return NEEDS_HUMAN;
  // A page whose load waits for the person says nothing more, and what it sent is told of anyway.
  if (postsRefused(page) !== on.posted) return ACTED;
  // The list, or the page around its frame, may be another site's by now.
  const waits = () => setTimeout(SITE_MS, "", { signal: turn.stops, ref: false });
  const at = frame.isDetached() ? page.getURL() : await Promise.race([addressOf(frame), waits()]);
  return [page.getURL(), at].every((one) => onConfirmedSite(one, turn.sites)) ? ACTED : OFF_SITE;
}

/** What `cause`, which stopped a press or a load, answers, once the turn still is at work. */
function failedMore(cause: unknown, { stillAtWork }: Turn): MoreAnswer {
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

/** What the act on the control `ref` came to, once the link it may name is open. */
async function toldOf(turn: Turn, ref: string, done: Done | undefined): Promise<MoreAnswer> {
  if (done === undefined) return { refused: turn.reader.boxWaits() ? "page_box" : "not_read" };
  const { page, answer } = done;
  return "opens" in answer ? openMore(turn, page, ref, answer.opens) : answer;
}

/** Takes `act` on the latest read of the tab, and opens the link it names once the read is over. */
async function takeMore(turn: Turn, act: OnControl["act"]): Promise<MoreResult> {
  const { reader } = turn;
  const done = await reader.inRead(async (tab, all, page): Promise<Done> => {
    await pressOver(page, { ended: turn.stops, stillAtWork: turn.stillAtWork });
    const seen = all.get(act.ref);
    if (seen === undefined) return { page, answer: { refused: "unknown_element" } as const };
    // Before anything counts as the agent's, which would end the person's own press.
    turn.stillAtWork();
    const posted = postsRefused(page);
    const on = { turn, act, tab, page, seen, posted };
    const lookup = await agentMoves(() =>
      withElement(tab, act.ref, (element) =>
        pressMore(element, on).catch((cause: unknown) => failedMore(cause, turn)),
      ),
    );
    if (lookup.gone) return { page, answer: { refused: "unknown_element" } as const };
    const answer = lookup.value;
    // The person's tab tells the agent nothing more, and a link waits once its page sent something.
    if ("refused" in answer && answer.refused === "persons_tab") return { page, answer };
    // What the page sent was held or stopped, also when it kept the press from ending well.
    const sent = workerStopped(page) || postsRefused(page) !== posted;
    return { page, answer: sent ? POSTED : answer };
  });
  const told = await toldOf(turn, act.ref, done);
  // The person may have taken the tab since. One that went to them with what the page sent was not
  // taken, so the agent still hears of that.
  if (!("pagePosted" in told) || turn.stops.aborted) turn.stillAtWork();
  // The agent hears nothing more of the person's tab.
  const theirs = "refused" in told && told.refused === "persons_tab";
  return !theirs && done !== undefined && boxCame(done.page) ? { ...told, openedBox: true } : told;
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
