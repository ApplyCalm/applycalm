// When something the agent found was, with the months that are saved, which only the review of a CV
// built with the agent shows. An end the person was asked about shows as they answered it.
import { useTranslation } from "react-i18next";
import type { ReviewEntry, ReviewGroup } from "../../shared/import-review.ts";
import { monthYear } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { type Fields, isYear } from "@applycalm/core/profile-forms";
import { endOf } from "./live.ts";

/** An end as Save writes it: null for now, or undefined before the person gave it. */
type End = string | null | undefined;

/** The end of `entry`, which is `to` where nobody has to ask. */
function endIn(entry: ReviewEntry | undefined, to: string | null, fields: Fields): End {
  if (entry?.askedEnd === undefined) return to;
  const end = endOf(entry, fields);
  if (end === "ended") return entry.askedEnd;
  if (end === "now") return null;
  return isYear(end) ? end : undefined;
}

/** Gives the words for a time from `from` to `to`, or undefined with neither. */
function useTime(): (from: string | null, to: End) => string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  return (from, to) => {
    const end = to ? monthYear(to, locale) : undefined;
    if (from === null) return end;
    const start = monthYear(from, locale);
    if (end !== undefined) return t("profile.years", { from: start, to: end });
    return to === null ? t("profile.toNow", { from: start }) : start;
  };
}

/** When the job of `group` ran, or undefined when nothing says so. */
export function useJobTime({ from, to, entries }: ReviewGroup, fields: Fields) {
  const own = entries.find(({ type }) => type === "role");
  return useTime()(from, endIn(own, to, fields));
}

/** When a study, a certificate or anything else that is no job was. The CV prints it so. */
export function EntryDates({
  entry,
  fields,
}: {
  readonly entry: ReviewEntry;
  readonly fields: Fields;
}) {
  const { type, from = null, to = null } = entry;
  const time = useTime();
  const end = endIn(entry, to, fields);
  // A certificate has the day it was given and runs to no now.
  const shown = type === "certification" ? time(null, end ?? from) : time(from, end);
  if (type === "role" || shown === undefined) return null;
  return <p className="text-small text-ink-muted">{shown}</p>;
}
