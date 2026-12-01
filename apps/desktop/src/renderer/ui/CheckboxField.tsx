import { Checkbox } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { useId } from "react";
import { FOCUS } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

interface CheckboxFieldProps {
  readonly label: string;
  readonly defaultChecked?: boolean;
}

/** A check box with its label after it. */
export function CheckboxField({ label, defaultChecked = false }: CheckboxFieldProps) {
  const id = useId();
  return (
    <span className="flex items-center gap-2 text-small">
      <Checkbox.Root
        id={id}
        defaultChecked={defaultChecked}
        className={`grid size-4 shrink-0 place-items-center rounded-chip border border-line-strong bg-surface data-checked:border-accent data-checked:bg-accent data-checked:text-on-accent ${FOCUS}`}
      >
        <Checkbox.Indicator>
          <Icon icon={Check} className="size-3" />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <label htmlFor={id}>{label}</label>
    </span>
  );
}
