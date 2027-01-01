import { useTranslation } from "react-i18next";
import { Marked } from "../../parts/Marked.tsx";
import { ApplicationRow, type RowTime } from "../ApplicationRow.tsx";
import { reasonOf } from "../line-words.ts";
import { needMark, needWords } from "../need-words.ts";
import { WorkingLine } from "../WorkingLine.tsx";
import type { Row } from "./rows.ts";
import { STATUS_MARKS, WAITS } from "./status-marks.ts";
import { statusWords } from "./status-words.ts";

function Says({ says }: Pick<Row, "says">) {
  const { t } = useTranslation();
  if (says.kind === "working") return <WorkingLine />;
  if (says.kind === "needs")
    return says.lines.map((line) => (
      <Marked key={line} {...needMark(line)} text={needWords(t, line)} state />
    ));
  if (says.kind === "inLine") return <Marked {...WAITS} text={reasonOf(t, says)} state />;
  const stands = says.kind === "closed" ? "closed" : says.status;
  return <Marked {...STATUS_MARKS[stands]} text={statusWords(t)[stands]} state />;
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
