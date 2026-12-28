// The kinds of what waits, each with how many, as links to their places. One with nothing leads
// nowhere, so it is no link.
import { FOCUS } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import type { TurnKind, TurnSection } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { turnRoute } from "./turn-route.ts";

const kindName = (t: TFunction, kind: TurnKind): string =>
  ({
    addresses: t("turn.kinds.addresses"),
    changes: t("turn.kinds.changes"),
    questions: t("turn.kinds.questions"),
    ready: t("turn.kinds.ready"),
    rest: t("turn.kinds.rest"),
  })[kind];

const TAB = "flex min-h-8 items-center gap-2 px-3 py-1 text-body";
const BADGE =
  "grid h-5 min-w-5 place-items-center rounded-chip px-1 text-meta font-medium tabular-nums";

interface TurnTabsProps {
  readonly sections: readonly TurnSection[];
  readonly shown: TurnKind;
  /** Called on a press, which counts also where the address names that place already. */
  readonly onPick: (kind: TurnKind) => void;
}

export function TurnTabs({ sections, shown, onPick }: TurnTabsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <nav aria-label={t("turn.kindsLabel")}>
      {/* The first name lines up with the text over it. */}
      <ul className="-ms-3 flex flex-wrap gap-1">
        {sections.map(({ kind, rows }) => {
          const many = rows.length;
          const name = kindName(t, kind);
          const badge = (
            <span className={`${BADGE} ${many === 0 ? "bg-lit" : "bg-action text-on-action"}`}>
              {count(many, locale)}
            </span>
          );
          return (
            <li key={kind} data-kind={kind} data-count={many}>
              {many === 0 ? (
                <span className={`${TAB} text-ink-muted`}>
                  {name}
                  {badge}
                </span>
              ) : (
                <a
                  href={`#${turnRoute(kind)}`}
                  aria-current={kind === shown ? "true" : undefined}
                  onClick={() => onPick(kind)}
                  className={`${TAB} rounded-control hover:bg-lit/60 aria-[current=true]:bg-lit aria-[current=true]:font-medium ${FOCUS}`}
                >
                  {name}
                  {badge}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
