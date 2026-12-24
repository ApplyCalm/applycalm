// The button that starts pointing at a field, and the row that names the field pointed at. Nothing
// can lie over the page's native view, so the name stands above it, as the find bar does.
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import { Check, ChevronDown, ChevronUp, MousePointerClick, Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, IconButton } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { fieldKey } from "./field-draft.ts";
import { FieldName } from "./FieldName.tsx";
import type { Pointing } from "./use-pointing.ts";
import { useFieldWords } from "./use-field-words.ts";

// Its end edge stands under the toolbar's last button.
/** A row that stands under the browser's toolbar. */
export const ROW =
  "flex shrink-0 items-center gap-1 border-b border-line ps-4 pe-2 py-2 text-small";

interface PointButtonProps {
  readonly pointing: Pointing;
  /** A page is on show to point at. */
  readonly placed: boolean;
}

export function PointButton({ pointing: { on, blocked, toggle }, placed }: PointButtonProps) {
  const { t } = useTranslation();
  const does = on ? t("point.stop") : t("point.tell");
  return (
    <IconButton
      icon={MousePointerClick}
      name={t("point.start")}
      title={blocked ? t("feed.finishEdit") : does}
      data-part="point"
      aria-pressed={on}
      disabled={!placed || blocked}
      className="aria-pressed:bg-accent-soft aria-pressed:text-accent-ink"
      onClick={({ detail }) => toggle(detail === 0)}
    />
  );
}

interface NamedProps {
  readonly field: PointedField | undefined;
  /** The message names it. */
  readonly held: boolean;
  /** The message names as many as it can. */
  readonly full: boolean;
}

/** What the row says of `field` beside its name. A button in the message was not pressed. */
function useSaid({ field, held, full }: NamedProps): string {
  const { t } = useTranslation();
  const locale = useLocale();
  const words = useFieldWords();
  if (held && (field?.kind === "button" || field?.kind === "link")) return t("point.addedUnsent");
  if (held) return t("point.added");
  if (full) return t("point.most", { max: count(FIELDS_MOST, locale) });
  return field === undefined ? t("point.hint") : words(field).kind;
}

/** The field pointed at, or what to do, and what a screen reader hears as either changes. */
function Named(props: NamedProps) {
  const words = useFieldWords();
  const said = useSaid(props);
  const { field } = props;
  if (field === undefined)
    return (
      <p aria-live="polite" data-part="point-name" className="min-w-0 flex-1 text-ink-muted">
        {said}
      </p>
    );
  const name = words(field);
  return (
    <p
      aria-live="polite"
      data-part="point-name"
      title={name.whole}
      className="flex min-w-0 flex-1 items-center gap-2 font-medium"
    >
      <FieldName words={name} />
      <CutText text={said} title={said} className="min-w-0 shrink-2 font-normal text-ink-muted" />
    </p>
  );
}

/** The row under the toolbar while the person points, which picks a field by the keyboard too. */
function PointBar({ pointing }: { readonly pointing: Pointing }) {
  const { t } = useTranslation();
  const { over, fields, takesFocus, step, pick, end } = pointing;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (takesFocus) next.current?.focus({ preventScroll: true });
  }, [takesFocus]);
  const full = fields.length >= FIELDS_MOST;
  const held = over !== undefined && fields.some((field) => fieldKey(field) === fieldKey(over));
  return (
    <div role="group" aria-label={t("point.bar")} data-part="point-bar" className={ROW}>
      <Named field={over} held={held} full={full} />
      <IconButton icon={ChevronUp} name={t("point.previous")} onClick={() => step(-1)} />
      <IconButton ref={next} icon={ChevronDown} name={t("point.next")} onClick={() => step(1)} />
      <IconButton
        // The words that say so are cut away by a long question in a narrow pane.
        icon={held ? Check : Plus}
        name={t("point.add")}
        // A disabled button would drop the focus the moment its field is added.
        aria-disabled={over === undefined || held || full}
        className="aria-disabled:cursor-default aria-disabled:text-line-strong aria-disabled:hover:bg-transparent"
        onClick={() => {
          if (over !== undefined && !held && !full) pick();
        }}
      />
      <Button size="small" kind="plain" title={t("point.stop")} onClick={end}>
        {t("point.done")}
      </Button>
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
