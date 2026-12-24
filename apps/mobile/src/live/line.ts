// The one line under the page: what became of what the person did, or who holds the page.
import type { PageShown, Told } from "./page-shown.ts";

/** How the page on show ended: it did not open, or it stopped working. */
type Ended = "notOpened" | "crashed";
export type Line =
  | Told
  | NonNullable<PageShown["locked"]>
  | Ended
  | "asks"
  | "message"
  | "held"
  | "yours"
  | "working"
  | "free";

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
}

export function lineOf(now: Now): Line | undefined {
  const { ready, asks, locked, told, ended, box, held, yours, working } = now;
  // Who holds the page now is not known, and the banner over it says why.
  if (!ready) return told === "lost" ? told : undefined;
  if (asks) return "asks";
  const page = locked ?? told ?? ended;
  if (page !== undefined) return page;
  // Whoever has the page reads its message over it.
  if (box !== undefined && !yours) return "message";
  if (held) return "held";
  if (yours) return "yours";
  return working ? "working" : "free";
}
