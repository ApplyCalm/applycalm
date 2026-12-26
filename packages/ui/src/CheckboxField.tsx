import { Checkbox } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";
import { FOCUS } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

interface CheckboxFieldProps {
  readonly label: ReactNode;
  readonly defaultChecked?: boolean;
  /** Whether it is checked, where its owner keeps that. */
  readonly checked?: boolean;
  readonly disabled?: boolean;
  /** The id of the words that say more of it, such as why it is off. */
  readonly describedBy?: string | undefined;
  /** The name it is sent under when the form is read, with the value "on" when checked. */
  readonly name?: string;
  /** Called with whether it is checked after each change. */
  readonly onCheckedChange?: (checked: boolean) => void;
}

/** A check box with its label after it. */
export function CheckboxField({
  label,
  defaultChecked = false,
  checked,
  disabled = false,
  describedBy,
  name,
  onCheckedChange,
}: CheckboxFieldProps) {
  const id = useId();
  return (
    <span className="flex items-center gap-2 text-small">
      <Checkbox.Root
        id={id}
        name={name}
        {...(checked === undefined ? { defaultChecked } : { checked })}
        disabled={disabled}
        aria-describedby={describedBy}
        onCheckedChange={(next) => onCheckedChange?.(next)}
        className={`grid size-4 shrink-0 place-items-center rounded-chip border border-line-strong bg-surface data-checked:border-action data-checked:bg-action data-checked:text-on-action data-disabled:opacity-60 ${FOCUS}`}
      >
        <Checkbox.Indicator>
          <Icon icon={Check} />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <label htmlFor={id} className={disabled ? "text-ink-muted" : "cursor-pointer"}>
        {label}
      </label>
    </span>
  );
}
