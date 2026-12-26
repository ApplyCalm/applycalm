import CalendarOff from "lucide-react-native/icons/calendar-off";
import { useTranslation } from "react-i18next";
import { Marked } from "../../parts/Marked.tsx";
import { ApplicationRow, type RowTime } from "../ApplicationRow.tsx";
import { reasonOf, WAITS } from "../line-words.ts";
import { needMark, needWords } from "../need-words.ts";
import { WorkingLine } from "../WorkingLine.tsx";
import type { Row } from "./rows.ts";
import { STATUS_MARKS, statusWords } from "./status-words.ts";

function Says({ says }: Pick<Row, "says">) {
  const { t } = useTranslation();
  if (says.kind === "working") return <WorkingLine />;
  if (says.kind === "needs")
    return says.lines.map((line) => (
      <Marked key={line} {...needMark(line)} text={needWords(t, line)} state />
    ));
  if (says.kind === "inLine") return <Marked {...WAITS} text={reasonOf(t, says)} state />;
  if (says.kind === "closed")
    return <Marked icon={CalendarOff} tone="inkMuted" text={t("record.postingClosed")} state />;
  return <Marked {...STATUS_MARKS[says.status]} text={statusWords(t)[says.status]} state />;
}

interface ListedRowProps {
  readonly row: Row;
  readonly time: RowTime | undefined;
}

/** One application of all, and how it stands. */
export function ListedRow({ row, time }: ListedRowProps) {
  return (
    <ApplicationRow of={row} time={time}>
      <Says says={row.says} />
    </ApplicationRow>
  );
}
