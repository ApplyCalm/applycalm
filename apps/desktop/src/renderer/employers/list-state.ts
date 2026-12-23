// What the page says of an employer's job list: when it was read, and why it could not be.
import type { TFunction } from "i18next";
import type { FollowedEmployer } from "../../shared/scout.ts";
import { dayAndClock, isolated, type Locale } from "../format.ts";

const SYSTEM_NAMES = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  "lever-eu": "Lever",
  ashby: "Ashby",
} as const;

type Told = Pick<FollowedEmployer, "system" | "readAt" | "dueAt" | "problem">;

function problemWords(t: TFunction, { system, problem }: Told): string | undefined {
  if (problem === null) return undefined;
  const named = { system: SYSTEM_NAMES[system] };
  const words = {
    gone: t("employers.gone", named),
    refused: t("employers.refused", named),
    noAnswer: t("employers.noAnswer", named),
    unreadable: t("employers.unreadable", named),
    tooLong: t("employers.tooLong"),
  };
  return words[problem];
}

export interface ListState {
  /** When the list was last read, and where. */
  readonly read: string;
  /** Why the last request gave no list, and when the next one goes out. */
  readonly problem: string | undefined;
}

export function listState(t: TFunction, employer: Told, locale: Locale, now: number): ListState {
  const { system, readAt, dueAt, problem } = employer;
  const wrong = problemWords(t, employer);
  // A date beside the system's Latin name would change places with it in an Arabic line.
  const at = (moment: string) => isolated(dayAndClock(new Date(moment), locale));
  const named = { system: SYSTEM_NAMES[system] };
  // An employer followed again waits for its list's old turn, and the page says until when.
  const waits = problem === null && Date.parse(dueAt) > now;
  const unread = waits
    ? t("employers.notReadUntil", { ...named, when: at(dueAt) })
    : t("employers.notRead");
  // The jobs of the first list read count as known, so one added while it cannot be read is missed.
  const again = [t("employers.again", { when: at(dueAt) })];
  if (readAt === null) again.push(t("employers.newAfterFirst"));
  return {
    read: readAt === null ? unread : t("employers.read", { ...named, when: at(readAt) }),
    problem: wrong === undefined ? undefined : [wrong, ...again].join(" "),
  };
}
