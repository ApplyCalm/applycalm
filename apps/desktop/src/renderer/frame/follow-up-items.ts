// The row menu's commands for the follow-up reminder of an application the person sent.
import { Bell, BellOff, BellRing, CalendarClock, Check, CircleCheck } from "lucide-react";
import {
  followUpDays,
  followUpDue,
  followUpHeading,
  laterDay,
  laterWords,
} from "../applications/follow-up-days.ts";
import type { Command } from "./Commands.tsx";
import type { RestAbout } from "./rest-items.ts";

/** Done and a few days more for a due reminder, Remove for one to come, and the days to choose. */
export function followUpItems({
  t,
  locale,
  job,
  save,
}: Omit<RestAbout, "state" | "now">): Command[] {
  if (job.status !== "applied") return [];
  const today = new Date();
  const set = (day: string | null) => () =>
    save(day === null ? "followUpOff" : "followUp", () =>
      window.applycalm.setFollowUp({ application: job.id, day }),
    );
  const choose: Command = {
    label: job.followUpOn === undefined ? t("followUp.set") : t("followUp.change"),
    icon: Bell,
    keepRow: true,
    choices: {
      label: followUpHeading(t, today, locale),
      items: followUpDays(t, today, locale).map(({ value, label, note }) => ({
        label,
        icon: value === job.followUpOn ? Check : CalendarClock,
        keepRow: true,
        ...(note === undefined ? {} : { detail: note }),
        run: set(value),
      })),
    },
  };
  if (job.followUpOn === undefined) return [choose];
  if (!followUpDue(job, today))
    return [choose, { label: t("followUp.remove"), icon: BellOff, keepRow: true, run: set(null) }];
  return [
    { label: t("followUp.done"), icon: CircleCheck, keepRow: true, run: set(null) },
    { label: laterWords(t, locale), icon: BellRing, keepRow: true, run: set(laterDay(today)) },
    choose,
  ];
}
