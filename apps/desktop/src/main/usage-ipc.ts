// The IPC handlers of Settings' Usage page, and the counting of each turn it shows.
import {
  clearUsage,
  dropOldUsage,
  dropUsagePrice,
  keepUsageFor,
  setUsagePrice,
  usageDays,
  usageFrom,
  usagePrices,
  workedOnFrom,
} from "@applycalm/core/usage";
import type { BrowserWindow } from "electron";
import { Effect, Schema } from "effect";
import {
  KeptDaysSchema,
  PricedSchema,
  USAGE_CHANNELS,
  UsageFromSchema,
  UsagePriceSchema,
} from "../shared/usage.ts";
import { handle } from "./ipc.ts";
import { type Counted, counting, type Keeping } from "./used-turns.ts";

/** What the page shows from `from` on. */
const shown = (from: number) => {
  const at = new Date(from).toISOString();
  return Effect.gen(function* () {
    yield* dropOldUsage;
    return {
      rows: yield* usageFrom(at),
      applications: yield* workedOnFrom(at),
      prices: yield* usagePrices,
      keptDays: yield* usageDays,
    };
  });
};

/** Serves the page, and gives `setup` with each of its harnesses counting what its turns use. */
export function serveUsage<T extends Counted>(
  window: BrowserWindow,
  setup: T,
  { workspace, failed }: Pick<Keeping, "workspace" | "failed">,
): T {
  const told = () => {
    if (!window.isDestroyed()) window.webContents.send(USAGE_CHANNELS.changed);
  };
  const changing = <A, E>(effect: Parameters<typeof workspace<A, E>>[0]) =>
    workspace(effect).then(told);
  handle(window, USAGE_CHANNELS.get, UsageFromSchema, (from) => workspace(shown(from)));
  handle(window, USAGE_CHANNELS.keepFor, KeptDaysSchema, (days) => changing(keepUsageFor(days)));
  handle(window, USAGE_CHANNELS.clear, Schema.Undefined, () => changing(clearUsage));
  handle(window, USAGE_CHANNELS.setPrice, UsagePriceSchema, (price) =>
    changing(setUsagePrice(price)),
  );
  handle(window, USAGE_CHANNELS.dropPrice, PricedSchema, (of) => changing(dropUsagePrice(of)));
  // Counts past their time go as the app starts too, where nobody opens the page.
  void workspace(dropOldUsage).catch(failed);
  return counting(setup, { workspace, failed, told });
}
