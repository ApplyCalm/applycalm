import { needLines } from "@applycalm/core/phone-link/need-lines";
import { useTranslation } from "react-i18next";
import { Marked } from "../parts/Marked.tsx";
import { ApplicationRow, type RowTime } from "./ApplicationRow.tsx";
import type { Need } from "@applycalm/core/phone-side/needs";
import { needMark, needWords } from "./need-words.ts";

interface NeedRowProps {
  readonly need: Need;
  readonly time?: RowTime | undefined;
  readonly onOpen?: () => void;
}

/** One application that waits for the person, and what it needs. */
export function NeedRow({ need, ...props }: NeedRowProps) {
  const { t } = useTranslation();
  return (
    <ApplicationRow of={need} {...props}>
      {needLines(need).map((line) => (
        <Marked key={line} {...needMark(line)} text={needWords(t, line)} state />
      ))}
    </ApplicationRow>
  );
}
