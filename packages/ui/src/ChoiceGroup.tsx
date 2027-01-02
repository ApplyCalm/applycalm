import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

export interface Choice<V extends string> {
  readonly value: V;
  readonly label: ReactNode;
  readonly icon?: LucideIcon;
}

interface ChoiceGroupProps<V extends string> {
  readonly label: string;
  readonly choices: readonly Choice<V>[];
  /** Null while none of them is what holds now, so the person can press each. */
  readonly value: V | null;
  readonly onChange: (value: V) => void;
  /** In a settings row, whose title shows its name, the name is only read aloud. */
  readonly hideLabel?: boolean;
  /** The choice stands, but does nothing now, so it takes no press. */
  readonly disabled?: boolean;
  /** As wide as what holds it, in equal parts, such as over the picture it changes. */
  readonly fill?: boolean;
}

/** A row of named choices with one current, all visible at once (DESIGN.md, rule 24). */
export function ChoiceGroup<V extends string>({
  label,
  choices,
  value,
  onChange,
  hideLabel = false,
  disabled = false,
  fill = false,
}: ChoiceGroupProps<V>) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-2">
      <span
        id={labelId}
        className={hideLabel ? "sr-only" : "text-small font-medium text-ink-muted"}
      >
        {label}
      </span>
      <RadioGroup<V | null>
        aria-labelledby={labelId}
        value={value}
        disabled={disabled}
        onValueChange={(next) => (next === null ? undefined : onChange(next))}
        className={`inline-flex min-h-9 flex-wrap gap-1 rounded-control border border-line-strong bg-surface p-0.5 ${fill ? "w-full *:flex-1 *:justify-center" : "w-fit"}`}
      >
        {choices.map((choice) => (
          <Radio.Root
            key={choice.value}
            value={choice.value}
            className="flex cursor-pointer items-center gap-2 rounded-chip px-3 py-1 text-small text-ink outline-link focus-visible:outline-2 focus-visible:outline-offset-2 data-checked:bg-lit data-checked:text-ink data-checked:ring-1 data-checked:ring-link data-disabled:cursor-default data-disabled:text-ink-muted data-disabled:data-checked:bg-sunken data-disabled:data-checked:text-ink-muted data-disabled:data-checked:ring-line-strong"
          >
            {choice.icon === undefined ? null : (
              <choice.icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
            )}
            <span>{choice.label}</span>
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}
