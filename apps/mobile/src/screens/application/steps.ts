// How far an application is, in the four steps of its page, as the computer tells it.
import type { PhoneJob } from "@applycalm/core/phone-link/job";

export type Step = NonNullable<PhoneJob["step"]>;
const STEPS: readonly Step[] = ["site", "cv", "form", "submit"];
export interface StepNow {
  readonly step: Step;
  readonly state: "done" | "now" | "later";
}

/**
 * The four steps, or undefined where the computer names none, as for an application by email.
 * Nothing says that an application was sent, so Submit is never done.
 */
export function stepsOf({ step: now }: PhoneJob): readonly StepNow[] | undefined {
  if (now === undefined) return undefined;
  const at = STEPS.indexOf(now);
  return STEPS.map((step, index) => ({
    step,
    state: index < at ? "done" : index === at ? "now" : "later",
  }));
}
