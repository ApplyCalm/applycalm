// What a run's feed tells of the CV for a job: the one the agent proposed and the person's choice.
import { CvAsksAgain } from "@applycalm/core/cv-asks-again";
import { Schema } from "effect";

const at = { at: Schema.String };

export const FitEvent = Schema.Struct({
  kind: Schema.Literal("fit"),
  cv: Schema.Int,
  reasons: Schema.Array(Schema.String),
  /** Why it asks though the person chose a CV in Find jobs. */
  again: Schema.optionalKey(CvAsksAgain),
  ...at,
});

export const CvChoiceEvent = Schema.Struct({
  kind: Schema.Literal("cvChoice"),
  cv: Schema.Int,
  /** One press gave the CV to two models (core's run-events.ts). */
  two: Schema.optionalKey(Schema.Struct({ with: Schema.Int })),
  /** The person chose it in Find jobs, for the agent to adjust or to go as it is. */
  ahead: Schema.optionalKey(Schema.Literals(["adjust", "asIs"])),
  ...at,
});
