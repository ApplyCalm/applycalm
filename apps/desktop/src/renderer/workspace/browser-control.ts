// Who drives the page on show and what the toolbar offers there, for the application that is open.
import type { BrowserActivity } from "../../shared/job.ts";

type Fill = Extract<BrowserActivity, object>;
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
  readonly busy: boolean;
  readonly control: Control | undefined;
}

/** Take control names the open application alone, and main checks its turn again. */
export function controlOnShow(activity: BrowserActivity | undefined, pane: Pane): Drives {
  const { application, placed, failed, handBack } = pane;
  const fill = typeof activity === "object" ? activity : undefined;
  const mine = fill?.application === application ? fill : undefined;
  const unknown = failed || activity === undefined;
  const reads = !unknown && activity === "reading";
  const back = unknown || fill !== undefined || handBack === undefined ? undefined : { handBack };
  return {
    agent: unknown || !placed ? null : mine !== undefined || reads,
    reads,
    busy: unknown || activity !== "idle",
    // Hand back starts a new turn, which opens the page again where none is open.
    control: placed && mine !== undefined ? mine : back,
  };
}
