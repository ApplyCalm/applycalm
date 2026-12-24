// Take control in the browser pane (ARCHITECTURE §4.3).
import type { FillTurnSchema } from "../shared/job.ts";

type Fill = typeof FillTurnSchema.Type;

/** `take` for the fill of the application that is `open`, as no other one's page is on show. */
export const takeOnShow =
  (open: () => number | undefined, take: (fill: Fill) => Promise<void>) =>
  async (fill: Fill): Promise<void> => {
    if (Number(fill.application) === open()) await take(fill);
  };
