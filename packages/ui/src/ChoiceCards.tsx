import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Check } from "lucide-react";
import { useId } from "react";
import type { Choice } from "./ChoiceGroup.tsx";
import { Icon } from "./Icon.tsx";

interface ChoiceCardsProps<V extends string> {
  readonly label: string;
  readonly choices: readonly Pick<Choice<V>, "value" | "label">[];
  readonly value: V;
  readonly onChange: (value: V) => void;
}

/** Named choices with one current, in two columns, as the providers in T3 Code's Add provider. */
export function ChoiceCards<V extends string>(props: ChoiceCardsProps<V>) {
  const { label, choices, value, onChange } = props;
  const labelId = useId();
  return (
    <div className="@container/cards flex flex-col gap-2">
      <span id={labelId} className="text-small font-medium">
        {label}
      </span>
      <RadioGroup<V>
        aria-labelledby={labelId}
        value={value}
        onValueChange={(next) => onChange(next)}
        className="grid grid-cols-1 gap-2 @min-[28rem]/cards:grid-cols-2"
      >
        {choices.map((choice) => (
          <Radio.Root
            key={choice.value}
            value={choice.value}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-line-strong bg-surface px-3 text-body font-medium text-ink outline-link hover:bg-lit focus-visible:outline-2 data-checked:border-link data-checked:bg-lit"
          >
            <span className="min-w-0 flex-1 truncate">{choice.label}</span>
            <Radio.Indicator>
              <Icon icon={Check} />
            </Radio.Indicator>
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}
