import type { PointedField } from "@applycalm/core/message-fields";
import { MousePointerClick, X } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton } from "@applycalm/ui";
import { isolated } from "../format.ts";
import { boxes } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { fieldKey, withoutField } from "./field-draft.ts";
import { FieldName } from "./FieldName.tsx";
import { useKept } from "./kept.ts";
import { useFieldWords } from "./use-field-words.ts";

interface FieldChipsProps {
  readonly fields: readonly PointedField[];
  /** Takes a field out of the message being written. A sent message keeps its own. */
  readonly onRemove?: (field: PointedField) => void;
  readonly className?: string;
  readonly list?: RefObject<HTMLUListElement | null>;
}

/** The fields a message names, each a chip, as T3 Code's composer and feed show a picked element. */
export function FieldChips({ fields, onRemove, className = "", list }: FieldChipsProps) {
  const { t } = useTranslation();
  const words = useFieldWords();
  if (fields.length === 0) return null;
  return (
    <ul
      ref={list}
      aria-label={t("point.fields")}
      data-part="pointed-fields"
      className={`flex max-w-full flex-wrap gap-1 ${className}`}
    >
      {fields.map((field) => {
        const said = words(field, fields);
        const [name, kind] = [isolated(said.whole), said.kind];
        return (
          <li
            key={fieldKey(field)}
            title={t("point.titled", { name, kind })}
            className={`flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-chip border border-line bg-surface ps-2 text-small text-ink ${onRemove ? "pe-1" : "pe-2"}`}
          >
            <Icon icon={MousePointerClick} className="text-accent" />
            <FieldName words={said} />
            <span className="sr-only">{kind}</span>
            {onRemove === undefined ? null : (
              <IconButton
                icon={X}
                size="small"
                name={t("point.remove", { name })}
                onClick={(event) => {
                  // The next chip moves under the pointer, so a double press takes out one.
                  if (event.detail <= 1) onRemove(field);
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The fields of the message being written, over its box as its files are. Each can be taken out. */
export function DraftFields({ draftKey }: { readonly draftKey: string }) {
  const [{ fields }, change] = useKept(boxes, draftKey);
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(fields.length);
  // A field picked is added at the end, which can be out of sight under the rows that show.
  useEffect(() => {
    if (fields.length > before.current) list.current?.scrollTo({ top: list.current.scrollHeight });
    before.current = fields.length;
  }, [fields.length]);
  return (
    <FieldChips
      fields={fields}
      list={list}
      className="max-h-24 overflow-y-auto"
      onRemove={(field) => {
        change((now) => withoutField(now, field));
        draftField(draftKey)?.focus();
      }}
    />
  );
}
