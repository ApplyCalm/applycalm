// The chips of Find jobs: one thing the person looks for, or one filter of a list, and the dashed
// button that adds another.
import { FOCUS, Icon, IconButton } from "@applycalm/ui";
import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

const DASHED = "flex min-h-8 items-stretch rounded-control border border-dashed border-line-strong";
/** The dashed frame of the button that adds a chip, which the row's item has as each chip does. */
export const ADD_ITEM = `${DASHED} shrink-0`;
export const ADD_CHIP = `inline-flex items-center gap-1.5 rounded-control px-2 text-small text-ink-muted hover:bg-lit hover:text-ink ${FOCUS}`;

export function Chips({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap items-center gap-2">
      {children}
    </ul>
  );
}

/** A chip with the button that takes it off. */
export function Chip({ name, onRemove }: { readonly name: string; readonly onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <li className="flex min-h-8 max-w-full items-center rounded-control border border-line bg-raised ps-3 text-small">
      <span dir="auto" className="min-w-0 wrap-anywhere">
        {name}
      </span>
      <IconButton icon={X} name={t("findJobs.remove", { name })} onClick={onRemove} />
    </li>
  );
}

/** A chip switched off, whose one press puts it back. */
export function ChipOff({ name, onAdd }: { readonly name: string; readonly onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <li className={`max-w-full ${DASHED}`}>
      <button
        type="button"
        aria-label={t("findJobs.putBack", { name })}
        className={`text-start ${ADD_CHIP}`}
        onClick={onAdd}
      >
        <Icon icon={Plus} />
        <span dir="auto" className="min-w-0 wrap-anywhere line-through">
          {name}
        </span>
      </button>
    </li>
  );
}
