// What the Usage page shows, read from the workspace.
import { usageDays, usageFrom, usagePrices, workedOnFrom } from "@applycalm/core/usage";
import { Effect } from "effect";
import { listedStatus } from "./listed-status.ts";

/** The counts from `from` on, in milliseconds, with the applications they were for. */
export const usageView = (from: number) => {
  const at = new Date(from).toISOString();
  return Effect.gen(function* () {
    const worked = yield* workedOnFrom(at);
    return {
      rows: yield* usageFrom(at),
      applications: worked.map((one) => ({ ...one, status: listedStatus(one.status) })),
      prices: yield* usagePrices,
      keptDays: yield* usageDays,
    };
  });
};
