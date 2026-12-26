import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { Language } from "../../languages.ts";
import { firstWeekday } from "../../native/this-phone.ts";
import { Card } from "../../parts/Card.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { LOCALE } from "../../when.ts";
import { AFTER_INITIAL } from "../ApplicationRow.tsx";
import { useDayNow } from "../../use.ts";
import { changedTime } from "../row-time.ts";
import { type GroupOf, groupsOf } from "./groups.ts";
import { ListedRow } from "./ListedRow.tsx";
import type { Row } from "./rows.ts";

function titleOf(t: TFunction, of: GroupOf, language: Language): string {
  if (of.kind !== "month")
    return of.kind === "today" ? t("applications.today") : t("applications.thisWeek");
  return new Intl.DateTimeFormat(LOCALE[language], {
    month: "long",
    ...(of.sameYear ? {} : { year: "numeric" }),
  }).format(new Date(of.year, of.month - 1));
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
  return groupsOf(rows, useDayNow(), firstWeekday()).map(({ of, rows: inGroup }) => (
    <Card
      key={of.kind === "month" ? `${of.year}-${of.month}` : of.kind}
      title={titleOf(t, of, language)}
      inset={AFTER_INITIAL}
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
