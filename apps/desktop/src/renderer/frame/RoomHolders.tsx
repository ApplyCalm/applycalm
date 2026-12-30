// The applications whose open pages leave no room for one more, each a link to it, under the words
// that ask the person to finish one of them (T3_FEATURES §2).
import { Button, FOCUS, measureEdges } from "@applycalm/ui";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { holdersOf } from "./line-rows.ts";
import { useLineJobs } from "./line-words.ts";
import { useFade } from "./use-fade.ts";

/** The names shown at first, as a computer with much memory keeps up to a hundred pages open. */
const FEW = 6;

/** The room a ring of the keyboard's takes at the edges of a list that cuts what is past them. */
const SCROLLS = "working-list -m-1 max-h-28 self-stretch overflow-y-auto p-1";

interface RoomHoldersProps {
  readonly className?: string;
  /** Whether all of the names scroll in a place of their own, where nothing around them scrolls. */
  readonly scrolls?: boolean;
  /** Runs as a link is pressed, as a drawer that holds the line closes. */
  readonly onPick?: (() => void) | undefined;
}

export function RoomHolders({ className = "", scrolls = false, onPick }: RoomHoldersProps) {
  const { t } = useTranslation();
  const { line, base } = useFrameData();
  const known = useLineJobs();
  const holders = line === undefined ? [] : holdersOf(line, known);
  const [all, setAll] = useState(false);
  const locale = useLocale();
  const list = useFade();
  const opened = useRef(false);
  // The names that came stand before the button, so the keyboard goes on from the first of them.
  useLayoutEffect(() => {
    if (all && opened.current) list.current?.querySelectorAll("a")[FEW]?.focus();
    opened.current = false;
  }, [all, list]);
  // One name more takes no more place than the button would.
  const long = holders.length > FEW + 1;
  // A list that got short and long again begins with a few.
  if (all && !long) setAll(false);
  if (holders.length === 0) return null;
  const change = () => {
    opened.current = !all;
    setAll(!all);
  };
  return (
    <div data-part="room-holders" className={`flex flex-col items-start gap-2 ${className}`}>
      <div
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className={scrolls && long && all ? SCROLLS : "max-w-full"}
      >
        <ul
          aria-label={t("line.holders")}
          className="flex max-w-full flex-wrap gap-x-3 gap-y-1 text-small"
        >
          {(long && !all ? holders.slice(0, FEW) : holders).map(({ id, name, role }) => (
            <li key={id} className="flex max-w-full min-w-0">
              <a
                href={`${base}workspace/${id}`}
                onClick={onPick}
                className={`min-w-0 truncate rounded-control text-link underline underline-offset-2 ${FOCUS}`}
              >
                {role === undefined ? (
                  <bdi>{name}</bdi>
                ) : (
                  t("line.holderJob", { company: isolated(name), role: isolated(role) })
                )}
              </a>
            </li>
          ))}
        </ul>
      </div>
      {long ? (
        <Button size="small" aria-expanded={all} onClick={change}>
          {all
            ? t("line.fewHolders")
            : t("line.allHolders", { count: holders.length, n: count(holders.length, locale) })}
        </Button>
      ) : null}
    </div>
  );
}
