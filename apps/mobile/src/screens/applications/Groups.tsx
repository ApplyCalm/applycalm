import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { Language } from "../../languages.ts";
import { firstWeekday } from "../../native/this-phone.ts";
import { Card } from "../../parts/Card.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { LOCALE } from "../../when.ts";
import { useAfterInitial } from "../ApplicationRow.tsx";
import { useDayNow } from "../../use.ts";
import { changedTime } from "../row-time.ts";
import { type GroupOf, groupsOf } from "./groups.ts";
import { ListedRow } from "./ListedRow.tsx";
import type { Row } from "./rows.ts";

function titleOf(t: TFunction, of: GroupOf, now: number, language: Language): string {
  const monthOf = (day: Date, year: { readonly year?: "numeric" } = {}) =>
    new Intl.DateTimeFormat(LOCALE[language], { month: "long", ...year }).format(day);
  if (of.kind === "month")
    return monthOf(new Date(of.year, of.month - 1), of.sameYear ? {} : { year: "numeric" });
  if (of.kind === "today") return t("applications.today");
  if (of.kind === "yesterday") return t("applications.yesterday");
  if (of.kind === "week") return t("applications.thisWeek");
  return t("applications.thisMonth", { month: monthOf(new Date(now)) });
}

interface GroupsProps {
  readonly rows: readonly Row[];
  /** The computer's time, while the phone can be sure of it. */
  readonly now: number | undefined;
}

/** The applications under the day, the week or the month they last changed in. */
export function Groups({ rows, now }: GroupsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const day = useDayNow();
  const inset = useAfterInitial();
  return groupsOf(rows, day, firstWeekday()).map(({ of, rows: inGroup }) => (
    <Card
      key={of.kind === "month" ? `${of.year}-${of.month}` : of.kind}
      title={titleOf(t, of, day, language)}
      inset={inset}
    >
      {inGroup.map((row) => (
        <ListedRow
          key={row.application}
          row={row}
          time={changedTime(t, { at: row.changedAt, now, language })}
        />
      ))}
    </Card>
  ));
}
