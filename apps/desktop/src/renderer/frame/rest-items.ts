// The row menu's commands that put an application aside and bring it back (T3_FEATURES §2).
import type { TFunction } from "i18next";
import { Bell, CalendarClock, CircleCheck, Clock, Undo2 } from "lucide-react";
import type { Locale } from "../format.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atRest, atWork } from "../applications/live-record.ts";
import { snoozeHeading, snoozeTimes } from "../applications/snooze-times.ts";
import type { Listed } from "../preview/model.ts";
import type { Command } from "./Commands.tsx";
import { settle, snooze } from "./job-saves.ts";
import type { Change } from "./save-failure.ts";

export interface RestAbout {
  readonly t: TFunction;
  readonly locale: Locale;
  readonly now: Date;
  readonly job: Listed;
  readonly state: ThreadState | undefined;
  /** Saves a change of the application, and says so when it could not. */
  readonly save: (what: Change, change: () => Promise<unknown>) => void;
}

function settleItems({ t, job, state, save }: RestAbout): Command[] {
  // A closed posting settled the application for good, so there is nothing to bring back.
  if (!atWork(job.status) || closedBeforeApplying(job)) return [];
  const settled = state !== undefined && state.settledAt !== null;
  return [
    {
      label: settled ? t("record.unsettle") : t("record.settle"),
      icon: settled ? Undo2 : CircleCheck,
      keepRow: true,
      run: () => save(settled ? "unsettled" : "settled", () => settle(job, !settled)),
    },
  ];
}

function snoozeItems({ t, locale, now, job, state, save }: RestAbout): Command[] {
  const settledIds = new Set(state !== undefined && state.settledAt !== null ? [job.id] : []);
  if (atRest(job, settledIds)) return [];
  const before = state?.snoozedUntil ?? null;
  const until = (time: string | null) => () =>
    save(time === null ? "unsnoozed" : "snoozed", () => snooze(job, time, before));
  if (state?.snoozedUntil && Date.parse(state.snoozedUntil) > now.getTime())
    return [{ label: t("record.unsnooze"), icon: Bell, keepRow: true, run: until(null) }];
  const today = new Date();
  return [
    {
      label: t("record.snooze"),
      icon: Clock,
      keepRow: true,
      choices: {
        label: snoozeHeading(t, today, locale),
        items: snoozeTimes(t, today, locale).map((time) => ({
          label: time.label,
          icon: CalendarClock,
          keepRow: true,
          ...(time.day === undefined ? {} : { detail: time.day }),
          run: until(time.until),
        })),
      },
    },
  ];
}

/** Settle or Unsettle, and Snooze with its times or Unsnooze. */
export const restItems = (about: RestAbout): Command[] => [
  ...settleItems(about),
  ...snoozeItems(about),
];
