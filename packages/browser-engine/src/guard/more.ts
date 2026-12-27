// What the agent may do while it looks for jobs on a page the person asked it to read: press a
// control that shows more of the list, and nothing else, as the owner chose on 2026-12-27
// (ARCHITECTURE §4.4). The app gives this mode for a turn (show-more.ts). No other turn asks here.
import { type Act, type Element, submitsForm } from "./act.ts";
import { isPager, saysNoMore, showsMore } from "./more-names.ts";
import { onConfirmedSite } from "./site.ts";

/** A control of the list's page, as the read and the page itself tell of it. */
export interface MoreControl extends Element {
  /** Whether a dialog stands around it. */
  readonly inDialog: boolean;
  /** Whether the page switched it off, as it does Next on its last page. */
  readonly off: boolean;
  /** Whether a person can see it: nothing fades, clips or hides it, its frame or what holds them. */
  readonly visible: boolean;
  /** Whether it stands right after a list of links, as a list's own button does. */
  readonly afterList: boolean;
  /** The labels of what stands around it, a pager's among them. */
  readonly labels: readonly string[];
  /** The words a person sees on it and in its place, or `unread` when the page kept them back. */
  readonly shows: readonly string[] | "unread";
  /** The address it leads to, when it is a link of the page itself and not of a frame in it. */
  readonly leadsTo?: string;
}

export interface MoreContext {
  /** The address of the page or the frame that holds the control. */
  readonly page: string;
  /** The address of the page the tab shows, which may hold that frame. */
  readonly tab: string;
  /** The addresses of the sites the person asked the agent to read. */
  readonly sites: readonly string[];
  /** Whether the page tells its site things over a socket, which no hold of layer 3 can stop. */
  readonly bySocket: boolean;
  /** How many controls the turn has pressed or opened, and how many it may, by its caller. */
  readonly pressed: number;
  readonly most: number;
}

/**
 * `only_shows_more`: the act is not this press. `nothing_more`: the page switched the control off.
 * `enough_shown`: the turn made all its presses.
 */
export type MoreRefusal = "only_shows_more" | "nothing_more" | "enough_shown" | "unknown_element";

export type MoreDecision =
  | { readonly verdict: "press" }
  /** ApplyCalm loads the link's address, as it does every link the agent follows. */
  | { readonly verdict: "open"; readonly address: string }
  | { readonly verdict: "refuse"; readonly reason: MoreRefusal }
  | { readonly verdict: "handoff"; readonly reason: "button_needs_human" | "site_not_confirmed" };

// A turn takes at most 40 jobs, and each press that is worth making shows one more.
const MOST_PRESSES = 40;

const refuse = (reason: MoreRefusal): MoreDecision => ({ verdict: "refuse", reason });
const NEEDS_HUMAN: MoreDecision = { verdict: "handoff", reason: "button_needs_human" };

/** Whether `control` shows more of the list by its whole name, and shows the person no other words. */
function isMore({ name, labels, afterList, shows }: MoreControl): boolean {
  const inPager = labels.some(isPager);
  return showsMore(name, { inPager, afterList }) && shows !== "unread" && shows.every(saysNoMore);
}

/** Whether a press on `control` is a plain click, which sends no form by itself. */
function isPlainButton(control: MoreControl): boolean {
  const [tag, type] = [control.tag.toLowerCase(), control.type?.toLowerCase()];
  if (control.role !== "button" || submitsForm(control)) return false;
  if (tag === "input") return type === "button";
  return tag === "div" || tag === "span" || (tag === "button" && type !== "reset");
}

const unhashed = (address: string): string => address.split("#", 1)[0] ?? address;

/** Whether the agent of a turn that looks for jobs may take `act` on `control`. */
export function decideMore(
  act: Act,
  control: MoreControl | undefined,
  { page, tab, sites, bySocket, pressed, most }: MoreContext,
): MoreDecision {
  if (act.kind !== "click") return refuse("only_shows_more");
  if (control === undefined) return refuse("unknown_element");
  // A script's address opens no page, so such a link is as one that leads nowhere.
  const leadsTo = /^javascript:/i.test(control.leadsTo ?? "") ? undefined : control.leadsTo;
  if (!isMore(control) || !control.visible || control.inDialog) return refuse("only_shows_more");
  if (leadsTo !== undefined && !onConfirmedSite(leadsTo, [page])) return refuse("only_shows_more");
  // A listed list in a page that is not listed is no list the person asked the agent to read.
  if (![page, tab].every((one) => onConfirmedSite(one, sites)))
    return { verdict: "handoff", reason: "site_not_confirmed" };
  if (control.off) return refuse("nothing_more");
  // Asked this way round, so a limit that is no number allows none.
  if (!(pressed < Math.min(most, MOST_PRESSES))) return refuse("enough_shown");
  if (control.inForm || control.inList === true || control.actsElsewhere === true)
    return NEEDS_HUMAN;
  if (control.role === "link") {
    // A link to the page it is on does its work by a script, which runs only on a press.
    const opens = leadsTo !== undefined && unhashed(leadsTo) !== unhashed(page);
    return opens ? { verdict: "open", address: leadsTo } : NEEDS_HUMAN;
  }
  return isPlainButton(control) && !bySocket ? { verdict: "press" } : NEEDS_HUMAN;
}
