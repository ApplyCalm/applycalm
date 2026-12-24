// The one line under the page: what became of what the person did, or who holds the page.
import type { PageShown, Told } from "./live-page.ts";

export type Line = Told | NonNullable<PageShown["locked"]> | "yours" | "working" | "free";

interface Now extends Pick<PageShown, "locked" | "told" | "yours"> {
  /** Whether the computer hears the phone now. */
  readonly ready: boolean;
  /** Whether the agent works on this application. */
  readonly working: boolean;
}

export function lineOf({ ready, locked, told, yours, working }: Now): Line | undefined {
  // Who holds the page now is not known, and the banner over it says why.
  if (!ready) return told === "lost" ? told : undefined;
  if (locked !== null || told !== undefined) return locked ?? told;
  if (yours) return "yours";
  return working ? "working" : "free";
}
