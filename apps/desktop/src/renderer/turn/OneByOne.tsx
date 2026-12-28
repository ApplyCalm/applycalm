// The CV changes and the forms, one application at a time. The one in hand stays
// until it waits no more, and then the one behind it takes its place.
import { Button } from "@applycalm/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import type { TurnKind, WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { TurnJob } from "./TurnJob.tsx";
import { type InHand, rowShown, shownSince, type Since } from "./turn-route.ts";
import type { Opens } from "./use-opens.ts";
import type { SiteAnswers } from "./use-site-answers.ts";

interface PlaceProps {
  readonly at: number;
  readonly total: number;
  /** It counts cards, where the tabs count applications. */
  readonly cards?: boolean;
  /** Nobody goes on while an answer is on its way. */
  readonly off?: boolean;
  readonly onMove: (to: number) => void;
}

/** Which of how many it is, with the way to the one before and after it. */
export function Place({ at, total, cards = false, off = false, onMove }: PlaceProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [first, last] = [at === 0, at === total - 1];
  const place = { at: count(at + 1, locale), total: count(total, locale) };
  return (
    <div data-part="place" className="flex flex-wrap items-center gap-2">
      <p className="me-auto text-small text-ink-muted tabular-nums">
        {cards ? t("turn.card", place) : t("turn.place", place)}
      </p>
      <Button
        size="small"
        icon={ChevronLeft}
        pointing
        disabled={first || off}
        onClick={() => onMove(at - 1)}
      >
        {t("turn.previous")}
      </Button>
      <Button
        size="small"
        icon={ChevronRight}
        pointing
        disabled={last || off}
        onClick={() => onMove(at + 1)}
      >
        {t("turn.next")}
      </Button>
    </div>
  );
}

export interface OneByOneProps {
  readonly rows: readonly WaitingJob[];
  readonly kind: Exclude<TurnKind, "rest" | "addresses" | "questions">;
  /** The application the page was opened for, if any, and what led there. */
  readonly asked: string | undefined;
  readonly ask: string;
  readonly opens: Opens;
  readonly answers: SiteAnswers;
  readonly state: SettingsState;
}

export function OneByOne({ rows, asked, ask, ...rest }: OneByOneProps) {
  const to: InHand | undefined = asked === undefined ? undefined : { id: asked, at: 0 };
  const [last, setLast] = useState<Since<InHand | undefined>>({ ask, shown: to });
  const from = shownSince(last, ask, to);
  const shown = rowShown(rows, from);
  // Kept as it is drawn, so the next one comes from the place the last one had.
  if (shown !== undefined && (last.ask !== ask || shown.id !== from?.id || shown.at !== from.at))
    setLast({ ask, shown });
  const row = rows.find(({ id }) => id === shown?.id);
  if (shown === undefined || row === undefined) return null;
  const move = (at: number) => {
    const next = rows[at];
    if (next !== undefined) setLast({ ask, shown: { id: next.id, at } });
  };
  return (
    <>
      {rows.length === 1 ? null : <Place at={shown.at} total={rows.length} onMove={move} />}
      <TurnJob key={row.id} row={row} {...rest} />
    </>
  );
}
