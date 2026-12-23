import type { PointedField } from "@applycalm/core/message-fields";
import { MousePointerClick, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CutText, Icon, IconButton } from "@applycalm/ui";
import { isolated } from "../format.ts";
import { boxes } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { fieldKey, withoutField } from "./field-draft.ts";
import { useKept } from "./kept.ts";
import { useFieldWords } from "./use-field-words.ts";

interface FieldChipsProps {
  readonly fields: readonly PointedField[];
  /** Takes a field out of the message being written. A sent message keeps its own. */
  readonly onRemove?: (field: PointedField) => void;
  readonly className?: string;
}

/** The fields a message names, each a chip, as T3 Code's composer and feed show a picked element. */
export function FieldChips({ fields, onRemove, className = "" }: FieldChipsProps) {
  const { t } = useTranslation();
  const words = useFieldWords();
  if (fields.length === 0) return null;
  return (
    <ul
      aria-label={t("point.fields")}
      data-part="pointed-fields"
      className={`flex max-w-full flex-wrap gap-1 ${className}`}
    >
      {fields.map((field) => {
        const { name, kind } = words(field);
        return (
          <li
            key={fieldKey(field)}
            title={t("point.titled", { name: isolated(name), kind })}
            className={`flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-chip border border-line bg-surface ps-2 text-small text-ink ${onRemove ? "pe-1" : "pe-2"}`}
          >
            <Icon icon={MousePointerClick} className="text-accent" />
            <CutText text={name} className="min-w-0" />
            <span className="sr-only">{kind}</span>
            {onRemove === undefined ? null : (
              <IconButton
                icon={X}
                size="small"
                name={t("point.remove", { name: isolated(name) })}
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
  return (
    <FieldChips
      fields={fields}
      className="max-h-24 overflow-y-auto"
      onRemove={(field) => {
        change((now) => withoutField(now, field));
        draftField(draftKey)?.focus();
      }}
    />
  );
}
