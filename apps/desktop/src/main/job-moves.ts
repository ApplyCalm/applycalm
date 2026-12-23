import type { Place } from "@applycalm/core/tracking";

/** The person's moves of applications, for as long as the app runs. */
export interface Moves {
  /** The number of the latest move the person made of each application, counted as each arrives. */
  readonly moves: Map<number, number>;
  /** Where each application the person archived stood before. */
  readonly archivedFrom: Map<number, Place>;
}

export const noMoves = (): Moves => ({ moves: new Map(), archivedFrom: new Map() });
