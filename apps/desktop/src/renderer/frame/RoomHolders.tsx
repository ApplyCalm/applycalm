// The applications whose open pages leave no room for one more, each a link to it, under the words
// that ask the person to finish one of them (T3_FEATURES §2).
import { FOCUS } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame-data.ts";
import { holdersOf } from "./line-rows.ts";
import { useLineJobs } from "./line-words.ts";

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
  if (holders.length === 0) return null;
  return (
    <ul
      data-part="room-holders"
      aria-label={t("line.holders")}
      className={`flex flex-wrap gap-x-3 gap-y-1 text-small ${className}`}
    >
      {holders.map(({ id, name }) => (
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
  );
}
