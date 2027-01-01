// Who drives the page on show and what the toolbar offers there, for the application that is open.
import type { BrowserActivity } from "../../shared/job.ts";

export type Fill = Extract<BrowserActivity, object>;
export type Control = Fill | { readonly handBack: string };

interface Pane {
  /** The open application, or none in a new one. */
  readonly application: string | undefined;
  /** Whether the pane has a page. */
  readonly placed: boolean;
  /** Whether the last read of who drives failed, so `activity` is the last fill known. */
  readonly failed: boolean;
  /** The application whose fill is due again, once it is. */
  readonly handBack: string | undefined;
}

export interface Drives {
  /** Whether the agent drives, or null where nothing says who does. */
  readonly agent: boolean | null;
  readonly reads: boolean;
  /** Whether the agent there has asked the person for a yes and waits for it. */
  readonly asks: boolean;
  readonly busy: boolean;
  readonly control: Control | undefined;
}

/**
 * What `activity` says of the open page alone: the person has it, so agents at work in tabs of
 * their own leave it idle once the open application's own turn, if it has one, is over.
 */
export const onThisPage = (activity: BrowserActivity, ownTurn: boolean): BrowserActivity =>
  activity === "person" && !ownTurn ? "idle" : activity;

/** Take control names the open application alone, and main checks its turn again. */
export function controlOnShow(activity: BrowserActivity | undefined, pane: Pane): Drives {
  const { application, placed, failed, handBack } = pane;
  const fill = typeof activity === "object" ? activity : undefined;
  const mine = fill?.application === application ? fill : undefined;
  const unknown = failed || activity === undefined;
  const waiting = activity === "waiting";
  const reads = !unknown && (activity === "reading" || waiting);
  const back = unknown || fill !== undefined || handBack === undefined ? undefined : { handBack };
  return {
    agent: unknown || !placed ? null : mine !== undefined || reads,
    reads,
    asks: !unknown && (waiting || mine?.waits === true),
    busy: unknown || activity !== "idle",
    // Hand back starts a new turn, which opens the page again where none is open.
    control: placed && mine !== undefined ? mine : back,
  };
}
