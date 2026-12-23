import type { CallCame, CallDid } from "@applycalm/core/run-calls";

/**
 * A call the agent made of one of ApplyCalm's tools, in the detailed view: what it did, what came
 * of it, and the name of the field it filled.
 */
export interface CallRow {
  readonly at: Date;
  readonly did: CallDid;
  readonly came: CallCame;
  readonly detail?: string;
  readonly links?: undefined;
}
