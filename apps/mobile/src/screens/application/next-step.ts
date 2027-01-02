// What the person does next about a run that stopped, where Try again alone does not mend it. The
// desktop has a button for each (its run-fixes.ts), and the phone says where to go on.
import type { TFunction } from "i18next";
import { dayNumber } from "../../ago.ts";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

export interface Steps {
  /** An application that starts from a link: the way on, or one beside Try again. */
  readonly link?: "main" | "second";
  /** There was no CV to propose, so another try needs one first. */
  readonly cv?: true;
  /** The agent is signed out on the computer. */
  readonly signIn?: true;
  /** The agent's account reached its limit, which resets at some time. */
  readonly limit?: true;
}

const STEPS: ReadonlyMap<string, Steps> = new Map<string, Steps>([
  // These never find the job by its company and role, however often they try.
  ["cliLink", { link: "main" }],
  ["piLink", { link: "main" }],
  ["tinyfishKey", { link: "main" }],
  ["openCodeSearch", { link: "second" }],
  ["noPage", { link: "second" }],
  ["noResults", { link: "second" }],
  ["noCv", { cv: true }],
  ["signedOut", { signIn: true }],
  ["cliSignedOut", { signIn: true }],
  ["usageLimit", { limit: true }],
]);

export const stepsAfter = (reason: string | null): Steps =>
  (reason === null ? undefined : STEPS.get(reason)) ?? {};

/** Whether a run that found no CV needs one before another try. One can be made since. */
export const needsCv = (cvs: readonly unknown[] | undefined): boolean => (cvs ?? []).length === 0;

interface Limit {
  /** When it resets, where the agent said it. */
  readonly resetsAt: string | undefined;
  readonly now: number;
  /** Whether the card has Try again. */
  readonly canRetry: boolean;
  readonly language: Language;
}

/** When a usage limit resets, and what to do until then. */
export function limitWords(t: TFunction, limit: Limit): string {
  const { resetsAt, now, canRetry, language } = limit;
  if (resetsAt === undefined)
    return canRetry ? t("job.after.limitUnknown") : t("job.after.limitUnknownThere");
  const at = Date.parse(resetsAt);
  if (at <= now) return canRetry ? t("job.after.limitOver") : t("job.after.limitOverThere");
  const as = (style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE[language], style).format(at);
  const time = as({ hour: "numeric", minute: "2-digit" });
  if (dayNumber(at) === dayNumber(now))
    return canRetry
      ? t("job.after.limitToday", { time })
      : t("job.after.limitTodayThere", { time });
  const date = as({ day: "numeric", month: "long" });
  return canRetry
    ? t("job.after.limitOn", { date, time })
    : t("job.after.limitOnThere", { date, time });
}
