// The CV and the language the person picks on the fit card, before they press Tailor and fill. As
// on the desktop, the CV the agent proposes and the posting's language stand until they pick others.
import type { PhoneJob } from "../phone-link/job.ts";

export type Fit = NonNullable<PhoneJob["fit"]>;

/** What the person picked. Each part stands as the agent proposed it until then. */
export interface Picked {
  readonly cv?: string;
  readonly language?: string;
}

/** Removing a picked CV must not silently put the proposed one in its place. */
export function choiceOf({ cvs, proposed, language }: Fit, picked: Picked) {
  const chosen = picked.cv ?? proposed;
  const cv = cvs.find(({ id }) => id === chosen)?.id;
  return { cv, language: picked.language ?? language };
}

/** Whether `now` asks what `before` asked, so that what the person picked still stands. */
export const sameFit = (before: Fit | null | undefined, now: Fit | null): boolean =>
  before?.proposed === now?.proposed &&
  before?.language === now?.language &&
  before?.reasons.join("\n") === now?.reasons.join("\n");
