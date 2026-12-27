// Why an application asks for its CV once more after the one yes of Find jobs (ARCHITECTURE §6.6).
import { Schema } from "effect";

/** Why the CV card asks though the person chose a CV from a list of jobs (job-yes.ts). */
export const CvAsksAgain = Schema.Union([
  Schema.Struct({ why: Schema.Literals(["gone", "changed"]) }),
  /** The full posting demands what the list did not name. */
  Schema.Struct({ why: Schema.Literal("gap"), gap: Schema.String }),
]);
export type CvAsksAgain = typeof CvAsksAgain.Type;
