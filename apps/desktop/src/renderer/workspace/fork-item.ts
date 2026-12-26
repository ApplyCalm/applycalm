// What the page's applications and feed hold of a fork, a second application for one job
// (docs/T3_FEATURES.md §2).
import type { Family, NoBringBack } from "../../shared/forks.ts";
import type { NamedJob } from "../frame/job-changes.tsx";

/** Which applications a row belongs with, and whether it can be forked. */
export interface Kin {
  readonly forkable?: true;
  /** The applications for one job share this, once one of them is a fork. */
  readonly family?: string;
  /** The application it is a fork of, by its id, while that one is kept. */
  readonly cameFrom?: string;
  /** It began as a fork, also of one that was deleted since. */
  readonly fork?: true;
}

/** The applications kept for the same job, itself among them. */
export interface Relatives {
  readonly forks?: Family;
}

/** The name of fork `id`, which tells it from the others for its job, or undefined for any other. */
export const forkName = (family: Family | undefined, id: string): string | undefined =>
  family?.fork ? (family.members.find((member) => member.id === id)?.name ?? undefined) : undefined;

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

/** When a fork of the application on show was made, while that fork is kept. */
export interface CopyMadeItem {
  readonly kind: "copyMade";
  readonly at: Date;
  readonly to: Relative;
}

/** Where a tailored CV can go back to. */
export interface BringBack {
  readonly to: Relative;
  /** Why it can't now. "maybeSent" is for a form that may have reached the employer. */
  readonly refused?: NoBringBack | "maybeSent";
  /** The strip over the message box says already that `to` was sent. */
  readonly told?: true;
}

/** What the card of the CV's changes offers beside its approval. */
export interface ForkCv {
  readonly bringBack?: BringBack;
  /** The person may start from another CV. */
  readonly chooseAnother?: true;
  /** The changes came from a fork, which is named while it is kept. */
  readonly brought?: { readonly from?: Relative };
  readonly compare?: ComparedCv;
}

/** The version of the CV that another model made in `other`. */
export interface ComparedCv {
  /** Made, the same as the one here, or not made yet. */
  readonly state: "ready" | "same" | "making" | "waiting";
  readonly other: Relative;
  /** The person made the copy by itself, so no press asked two models for the two. */
  readonly plain?: true;
  /** Whose version the person kept, once they kept one. */
  readonly kept?: "here" | "other";
  /** The copy, which the person may delete where both versions are the same. */
  readonly copy?: NamedJob;
}
