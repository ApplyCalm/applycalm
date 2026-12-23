// The button that starts pointing at a field, and the row that names the field pointed at. Nothing
// can lie over the page's native view, so the name stands above it, as the find bar does.
import { FIELDS_MOST } from "@applycalm/core/message-fields";
import { ChevronDown, ChevronUp, MousePointerClick, Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, IconButton } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { fieldKey } from "./field-draft.ts";
import type { Pointing } from "./use-pointing.ts";
import { useFieldWords } from "./use-field-words.ts";

const ROW = "flex shrink-0 items-center gap-1 border-b border-line px-4 py-2 text-small";

interface PointButtonProps {
  readonly pointing: Pointing;
  /** A page is on show to point at. */
  readonly placed: boolean;
}

export function PointButton({ pointing: { on, blocked, toggle }, placed }: PointButtonProps) {
  const { t } = useTranslation();
  return (
    <IconButton
      icon={MousePointerClick}
      name={t("point.start")}
      title={blocked ? t("feed.finishEdit") : t("point.start")}
      data-part="point"
      aria-pressed={on}
      disabled={!placed || blocked}
      className="aria-pressed:bg-accent-soft aria-pressed:text-accent-ink"
      onClick={({ detail }) => toggle(detail === 0)}
    />
  );
}

/** The field pointed at, or what to do, and what a screen reader hears as either changes. */
function Named({ pointing: { over, added }, full }: { pointing: Pointing; full: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const words = useFieldWords();
  const field = added ?? over;
  const { name, kind } = field === undefined ? { name: "", kind: "" } : words(field);
  const rest = full
    ? t("point.most", { max: count(FIELDS_MOST, locale) })
    : added === undefined
      ? kind
      : t("point.added");
  return (
    <p aria-live="polite" data-part="point-name" className="flex min-w-0 flex-1 items-center gap-2">
      {field === undefined ? (
        <span className="text-ink-muted">{full ? rest : t("point.hint")}</span>
      ) : (
        <>
          <CutText text={name} title={name} className="min-w-0 font-medium" />
          <span className="shrink-0 text-ink-muted">{rest}</span>
        </>
      )}
    </p>
  );
}

/** The row under the toolbar while the person points, which picks a field by the keyboard too. */
function PointBar({ pointing }: { readonly pointing: Pointing }) {
  const { t } = useTranslation();
  const { over, fields, byKeys = false, step, pick, end } = pointing;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (byKeys) next.current?.focus({ preventScroll: true });
  }, [byKeys]);
  const full = fields.length >= FIELDS_MOST;
  const held = over !== undefined && fields.some((field) => fieldKey(field) === fieldKey(over));
  return (
    <div role="group" aria-label={t("point.bar")} data-part="point-bar" className={ROW}>
      <Named pointing={pointing} full={full} />
      <IconButton icon={ChevronUp} name={t("point.previous")} onClick={() => step(-1)} />
      <IconButton ref={next} icon={ChevronDown} name={t("point.next")} onClick={() => step(1)} />
      <Button
        size="small"
        icon={Plus}
        // A disabled button would drop the focus the moment its field is added.
        aria-disabled={over === undefined || held || full}
        className="aria-disabled:cursor-default aria-disabled:border-line aria-disabled:text-ink-muted aria-disabled:hover:bg-raised"
        onClick={() => {
          if (over !== undefined && !held && !full) pick();
        }}
      >
        {t("point.add")}
      </Button>
      <IconButton icon={X} name={t("point.stop")} onClick={end} />
    </div>
  );
}

/** Why pointing did not begin, or ended by itself. */
function PointTrouble({ pointing: { trouble, end } }: { readonly pointing: Pointing }) {
  const { t } = useTranslation();
  return (
    <div data-part="point-trouble" className={ROW}>
      <p role="alert" className="min-w-0 flex-1">
        {trouble === "notYet" ? t("point.notYet") : t("point.unread")}
      </p>
      <IconButton icon={X} name={t("point.close")} onClick={end} />
    </div>
  );
}

/** What stands under the toolbar of pointing at a field: its row, its trouble, or nothing. */
export function PointRow({ pointing }: { readonly pointing: Pointing }) {
  if (pointing.on) return <PointBar pointing={pointing} />;
  return pointing.trouble === undefined ? null : <PointTrouble pointing={pointing} />;
}
