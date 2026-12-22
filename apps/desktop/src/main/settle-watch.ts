// The hourly look for applications with no activity for the days the person chose, which settle by
// themselves as T3 Code's threads do (ThreadSettlementService.ts).
import { settleInactive } from "@applycalm/core/settle";
import { type Settings, settleDaysOf } from "../shared/settings.ts";
import type { Workspace } from "./workspace.ts";

const SWEEP_MS = 60 * 60 * 1000;

export interface SettleWatchOptions {
  readonly workspace: Workspace;
  /** The person's settings, which hold the days without activity they chose. */
  readonly settings: () => Settings;
  /** Tells the page that the application settled. */
  readonly changed: (application: number) => void;
  readonly failed: (error: unknown) => void;
}

/** Settles what had no activity for the days chosen, unless the person chose never. */
export async function settleQuiet(options: SettleWatchOptions): Promise<void> {
  const days = settleDaysOf(options.settings());
  if (days === 0) return;
  for (const id of await options.workspace(settleInactive(days))) options.changed(id);
}

/** Settles what is due now, then looks again each hour while the app runs. */
export function watchSettling(options: SettleWatchOptions): void {
  const sweep = () => void settleQuiet(options).catch(options.failed);
  sweep();
  setInterval(sweep, SWEEP_MS);
}
