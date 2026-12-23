// The job's link a page outside the app sent ("Open in ApplyCalm", ARCHITECTURE §9), until it is in
// the box of a new application or the person dismisses it. The page keeps it, as it keeps drafts.
import type { JobLink } from "../../shared/job-link.ts";
import { isSetup } from "../setup/steps.ts";
import { boxes } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { isNewWorkspaceHash } from "./new-start.ts";

/** The key of a new application's box, which NewWorkspace names its draft by. */
export const NEW_BOX = "new";

export const arrivedLink = keptStore<JobLink | undefined>(undefined, (link) => link === undefined);

/**
 * Whether the box of a new application holds words of the person's. It takes no files, and a message
 * on its way can come back to it.
 */
export function draftInBox(): boolean {
  const { text, sending } = boxes.get(NEW_BOX);
  return text.trim() !== "" || sending === true;
}

/** Whether a message is on its way from that box, which gets its words back when the send fails. */
export const sendingFromBox = (): boolean => boxes.get(NEW_BOX).sending === true;

// The pages with fields the app keeps nowhere until they are saved: leaving one drops its words.
const FORMS = /^(?:profile\/|answers\/|cv\/import$|cv\/[^/]+\/edit$)/;

// Leaving an application closes its search tabs, with the words typed there.
const APPLICATION = /^workspace\/\d+$/;

/** What the notice of a waiting link says of the page and the box: what is in the link's way. */
export type InTheWay = "setup" | "settings" | "application" | "form" | "words" | "sending";

interface Meanwhile {
  /** Settings is open over the page, and what is typed there goes with it. */
  readonly covered?: boolean;
  readonly sending?: boolean;
}

export function waitsFor(
  route: string,
  draft: boolean,
  { covered = false, sending = false }: Meanwhile = {},
): readonly InTheWay[] {
  if (covered) return ["settings"];
  if (isSetup(route)) return ["setup"];
  return [
    ...(APPLICATION.test(route) ? ["application" as const] : []),
    ...(FORMS.test(route) ? ["form" as const] : []),
    ...(sending ? ["sending" as const] : draft ? ["words" as const] : []),
  ];
}

/** Whether the person may open the job over what is in its way. The rest has to end first. */
export const mayOpen = (ways: readonly InTheWay[]): boolean =>
  !ways.some((way) => way === "setup" || way === "settings" || way === "sending");

interface Moment {
  /** The page on screen, which the address may be about to change. */
  readonly route: string;
  /** A dialog, a menu or Settings is open, or the app is on its way to another page. */
  readonly busy: boolean;
  /** A field on the page holds words the app keeps nowhere. */
  readonly typed: boolean;
  readonly draft: boolean;
  /** The link comes now. Otherwise it waited, and the person went to another page. */
  readonly came: boolean;
}

/**
 * What the app does with a link by itself: put it in the box shown, open the box with it, or wait
 * for the person. A link that waited moves no page, as the person is at something else by then.
 */
export function moveFor({ route, busy, typed, draft, came }: Moment): "fill" | "open" | "wait" {
  if (busy || waitsFor(route, draft).length > 0) return "wait";
  if (isNewWorkspaceHash(route)) return "fill";
  return came && !typed ? "open" : "wait";
}

/** Puts `address` in the box in place of its words. */
export function fillBox(address: string): void {
  boxes.change(NEW_BOX, (box) => ({ ...box, text: address, unsent: false }));
  arrivedLink.change(NEW_BOX, () => undefined);
}
