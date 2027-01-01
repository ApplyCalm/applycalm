// One application of another computer, as it answers getJob. Made-up data only.
import type { PhoneJob } from "@applycalm/core/phone-link/job";

const line = (index: number) => ({
  text: `Line ${index}`,
  change: { index, kind: "added" as const, sources: [] },
});
export const CHANGES: NonNullable<PhoneJob["cvChanges"]> = {
  revision: "a",
  proposal: 1,
  language: "en",
  sections: [{ heading: "Experience", lines: [line(0), line(1)] }],
  off: [],
  original: { name: "shop.pdf", goes: true, hasText: true },
};
/** An application of the other computer whose CV changes wait for the person. */
export const JOB: PhoneJob = {
  application: "7",
  company: "Harbour Lane Books",
  role: "Shop manager",
  waits: "cvChanges",
  busy: false,
  turn: null,
  retry: null,
  questions: [],
  site: null,
  fit: null,
  cvChanges: CHANGES,
  ended: null,
  cvSaved: false,
};
