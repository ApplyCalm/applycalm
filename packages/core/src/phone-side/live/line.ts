// The one line under the page: what became of what the person did, or who holds the page.
import type { PageShown, Told } from "./page-shown.ts";

/** How the page on show ended: it did not open, or it stopped working. */
type Ended = "notOpened" | "crashed";
export type Line =
  | Told
  | NonNullable<PageShown["locked"]>
  | Ended
  | "takeNotOpened"
  | "notOpenedThere"
  | "takeCrashed"
  | "crashedThere"
  | "asks"
  | "message"
  | "messageThere"
  | "late"
  | "held"
  | "takeToSend"
  | "stands"
  | "review"
  | "yours"
  | "working";

/** Nothing is over while the tab loads its page again. */
export function endedOf(bar: PageShown["bar"]): Ended | undefined {
  if (bar === undefined || bar.loading) return undefined;
  if (bar.crashed === true) return "crashed";
  return bar.failed === undefined ? undefined : "notOpened";
}

interface Now extends Pick<PageShown, "locked" | "told" | "yours" | "box"> {
  /** Whether the computer hears the phone now. */
  readonly ready: boolean;
  /** Whether a button has waited a while for the computer's answer. */
  readonly asks: boolean;
  readonly ended: Ended | undefined;
  /** Whether ApplyCalm holds a form this page tried to send. */
  readonly held: boolean;
  /** Whether the agent works on this application. */
  readonly working: boolean;
  /** Whether a picture of the page is there, as nobody takes control without one. */
  readonly drawn: boolean;
  /** Whether no picture came for so long that the person may wait for nothing. */
  readonly late: boolean;
  /** Whether the form is filled in and waits for the person to send it. */
  readonly review: boolean;
  /** Whether the person sent a form, and nobody has said yet whether it arrived. */
  readonly wentOut: boolean;
}

/** What `ended` leaves the person to do. Without control, they have to take it first. */
function endOf(ended: Ended, { yours, drawn }: Now): Line {
  if (yours) return ended;
  if (ended === "notOpened") return drawn ? "takeNotOpened" : "notOpenedThere";
  return drawn ? "takeCrashed" : "crashedThere";
}

/** What the person still has to know of when the connection is gone. */
const LOSES: ReadonlySet<Told> = new Set<Told>(["lost", "cut", "maybeSent"]);

export function lineOf(now: Now): Line | undefined {
  const { ready, asks, locked, told, ended, box, held, yours, working } = now;
  // Who holds the page now is not known, and the banner over it says why.
  if (!ready) return told !== undefined && LOSES.has(told) ? told : undefined;
  if (asks) return "asks";
  // The computer takes no tap on a page whose form it held, however often the person tries.
  if (held && locked === null && told === "missed") return "stands";
  // A crash is why the person no longer holds the page.
  const end = ended && endOf(ended, now);
  const page = locked ?? (ended === "crashed" ? end : (told ?? end));
  if (page !== undefined) return page;
  // Whoever has the page reads its message over it.
  if (box !== undefined && !yours) return now.drawn ? "message" : "messageThere";
  if (held) return yours ? "held" : "takeToSend";
  if (now.late) return "late";
  // A line that asks them to send it, or says nothing of it, would have them send it again.
  if (yours && now.wentOut) return "formSent";
  if (yours) return now.review ? "review" : "yours";
  // Take control stands under it, and says all there is of a page nobody holds.
  return working ? "working" : undefined;
}
