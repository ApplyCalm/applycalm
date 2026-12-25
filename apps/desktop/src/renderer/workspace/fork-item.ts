// What the page's applications and feed hold of a fork, a second application for one job
// (docs/T3_FEATURES.md §2).
import type { Family, NoBringBack } from "../../shared/forks.ts";

/** Which applications a row belongs with, and whether it can be forked. */
export interface Kin {
  readonly forkable?: true;
  /** The applications for one job share this, once one of them is a fork. */
  readonly family?: string;
  /** The application it is a fork of, by its id, while that one is kept. */
  readonly cameFrom?: string;
}

/** The applications kept for the same job, itself among them. */
export interface Relatives {
  readonly forks?: Family;
}

/** One of the others, as the page names and opens it. */
export interface Relative {
  readonly name: string;
  readonly href: string;
}

/** Where the feed of a fork begins, with the application it came from while that one is kept. */
export interface ForkedItem {
  readonly kind: "forked";
  readonly at: Date;
  readonly from?: Relative;
}

/** What the card of the CV's changes offers beside its approval. */
export interface ForkCv {
  /** The application it can go back to, and why not now, if so. */
  readonly bringBack?: { readonly to: Relative; readonly refused?: NoBringBack };
  /** The person may start from another CV. */
  readonly chooseAnother?: true;
  /** The changes came from a fork, which is named while it is kept. */
  readonly brought?: { readonly from?: Relative };
}
