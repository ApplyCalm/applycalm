// The applications whose open pages leave no room for one more, each a link to it, under the words
// that ask the person to finish one of them (T3_FEATURES §2).
import { Button, FOCUS } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { holdersOf } from "./line-rows.ts";
import { useLineJobs } from "./line-words.ts";

/** The names shown at first, as a computer with much memory keeps up to a hundred pages open. */
const FEW = 6;

/** All of them scroll in a place of their own, so the message box under them stays in the window. */
const SCROLLS = "-m-0.5 max-h-40 overflow-y-auto overscroll-contain p-0.5";

interface RoomHoldersProps {
  readonly className?: string;
  /** Runs as a link is pressed, as a drawer that holds the line closes. */
  readonly onPick?: (() => void) | undefined;
}

export function RoomHolders({ className = "", onPick }: RoomHoldersProps) {
  const { t } = useTranslation();
  const { line, base } = useFrameData();
  const known = useLineJobs();
  const holders = line === undefined ? [] : holdersOf(line, known);
  const [all, setAll] = useState(false);
  const locale = useLocale();
  if (holders.length === 0) return null;
  // One name more takes no more place than the button would.
  const long = holders.length > FEW + 1;
  return (
    <div data-part="room-holders" className={`flex flex-col items-start gap-2 ${className}`}>
      <ul
        aria-label={t("line.holders")}
        className={`flex max-w-full flex-wrap gap-x-3 gap-y-1 text-small ${long && all ? SCROLLS : ""}`}
      >
        {(long && !all ? holders.slice(0, FEW) : holders).map(({ id, name }) => (
          <li key={id} className="flex max-w-full min-w-0">
            <a
              href={`${base}workspace/${id}`}
              onClick={onPick}
              className={`min-w-0 truncate rounded-control text-link underline underline-offset-2 ${FOCUS}`}
            >
              <bdi>{name}</bdi>
            </a>
          </li>
        ))}
      </ul>
      {long ? (
        <Button size="small" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("line.fewHolders") : t("line.allHolders", { n: count(holders.length, locale) })}
        </Button>
      ) : null}
    </div>
  );
}
