// The IPC handlers of Settings' Usage page, and the counting of each turn it shows.
import { clearUsage, dropUsagePrice, keepUsageFor, setUsagePrice } from "@applycalm/core/usage";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import {
  KeptDaysSchema,
  PricedSchema,
  USAGE_CHANNELS,
  UsageFromSchema,
  UsagePriceSchema,
} from "../shared/usage.ts";
import type { HeardLimits } from "./heard-limits.ts";
import { handle } from "./ipc.ts";
import { dropOld, forgetting } from "./usage-forget.ts";
import { usageView } from "./usage-view.ts";
import { type Counted, counting, type Keeping } from "./used-turns.ts";

/** Serves the page, and gives `setup` with each of its harnesses counting what its turns use. */
export function serveUsage<T extends Counted & Pick<HeardLimits, "onHeard">>(
  window: BrowserWindow,
  setup: T,
  { workspace, failed }: Pick<Keeping, "workspace" | "failed">,
): T {
  const of = { workspace, failed };
  const told = () => {
    if (!window.isDestroyed()) window.webContents.send(USAGE_CHANNELS.changed);
  };
  const changing = <A, E>(effect: Parameters<typeof workspace<A, E>>[0]) =>
    workspace(effect).then(told);
  handle(window, USAGE_CHANNELS.get, UsageFromSchema, async (from) => {
    await dropOld(of);
    return workspace(usageView(from));
  });
  handle(window, USAGE_CHANNELS.keepFor, KeptDaysSchema, (days) =>
    forgetting(of, keepUsageFor(days)).then(told),
  );
  handle(window, USAGE_CHANNELS.clear, Schema.Undefined, () =>
    forgetting(of, clearUsage).then(told),
  );
  handle(window, USAGE_CHANNELS.setPrice, UsagePriceSchema, (price) =>
    changing(setUsagePrice(price)),
  );
  handle(window, USAGE_CHANNELS.dropPrice, PricedSchema, (priced) =>
    changing(dropUsagePrice(priced)),
  );
  // Not over the limits' own channel, as a page that waits to start an application hears that one.
  setup.onHeard(told);
  // Counts past their time go as the app starts too, where nobody opens the page.
  void dropOld(of).catch(failed);
  return counting(setup, { ...of, told });
}
