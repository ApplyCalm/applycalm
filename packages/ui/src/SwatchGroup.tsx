import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Ban, Check } from "lucide-react";
import { Icon } from "./Icon.tsx";

export interface Swatch<V extends string> {
  readonly value: V;
  /** The colour in words, which its title shows and a screen reader reads. */
  readonly label: string;
  /** The token's class that fills it, or undefined for the choice of no colour. */
  readonly fill: string | undefined;
}

interface SwatchGroupProps<V extends string> {
  readonly label: string;
  readonly swatches: readonly Swatch<V>[];
  readonly value: V;
  readonly onChange: (value: V) => void;
  readonly disabled: boolean;
}

/** A row of colours with one current, marked with a check as well as its own ground. */
export function SwatchGroup<V extends string>(props: SwatchGroupProps<V>) {
  return (
    <RadioGroup<V>
      aria-label={props.label}
      value={props.value}
      onValueChange={(next) => props.onChange(next)}
      disabled={props.disabled}
      className="flex flex-wrap gap-1"
    >
      {props.swatches.map(({ value, label, fill }) => (
        <Radio.Root
          key={value}
          value={value}
          aria-label={label}
          title={label}
          className="grid size-8 place-items-center rounded-control outline-accent hover:bg-sunken focus-visible:outline-2 data-checked:bg-accent-soft data-checked:ring-1 data-checked:ring-accent data-disabled:opacity-50"
        >
          {fill === undefined ? (
            <Icon icon={Ban} className="text-ink-muted" />
          ) : (
            <span className={`grid size-5 place-items-center rounded-full text-on-accent ${fill}`}>
              <Radio.Indicator>
                <Icon icon={Check} />
              </Radio.Indicator>
            </span>
          )}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
