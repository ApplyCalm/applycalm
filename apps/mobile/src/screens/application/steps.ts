// How far an application is, in the four steps of its page, from what the computer says today.
import type { PhoneJob } from "@applycalm/core/phone-link/job";

const STEPS = ["site", "cv", "form", "submit"] as const;
export type Step = (typeof STEPS)[number];
export interface StepNow {
  readonly step: Step;
  readonly state: "done" | "now" | "later";
}

const CONFIRMED = ["siteConfirmed", "boardConfirmed", "framedConfirmed"];
const REFUSED = ["siteRefused", "boardRefused", "framedRefused"];
/** What the agent does only in a form whose site the person confirmed. */
const IN_FORM = ["filled", "attachedCv", "ready"];

/**
 * The four steps, or undefined where the computer does not tell them: after a no to the site the
 * person applies by hand, and the history is only the last things that happened. Nothing says that
 * an application was sent, so Submit is never done.
 */
export function stepsOf(job: PhoneJob): readonly StepNow[] | undefined {
  const { waits, site, cvSaved, forms = [], history } = job;
  if (history === undefined) return undefined;
  const past = history.map(({ what }) => what);
  const answer = past.findLast((what) => CONFIRMED.includes(what) || REFUSED.includes(what));
  if (site === null && answer !== undefined && REFUSED.includes(answer)) return undefined;
  const inForm =
    waits === "ready" ||
    waits === "form" ||
    forms.length > 0 ||
    past.some((what) => IN_FORM.includes(what));
  const done: Readonly<Record<Step, boolean>> = {
    site: site === null && (answer !== undefined || inForm),
    cv: cvSaved,
    form: waits === "ready" || past.at(-1) === "ready",
    submit: false,
  };
  const now = STEPS.findIndex((step) => !done[step]);
  // A site asked about again comes first, whatever was done before it.
  if (site === null && STEPS.slice(now).some((step) => done[step])) return undefined;
  return STEPS.map((step, at) => ({
    step,
    state: at < now ? "done" : at === now ? "now" : "later",
  }));
}
