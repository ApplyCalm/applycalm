import { CheckboxField } from "@applycalm/ui";
import type { ShownAgent } from "../../../shared/shown-agent.ts";
import { MARKS } from "../../workspace/AgentPicker.tsx";
import { providerName } from "../providers/provider-words.ts";
import { type Group, type Measure, measured } from "./figures.ts";
import { UsageBar } from "./UsageBar.tsx";
import { measureWords, type Speak } from "./usage-words.ts";

type Provider = ShownAgent["provider"];

/** A provider's mark, or its room where it has none, so the names stand on one line. */
export function ProviderMark({ provider }: { readonly provider: Provider }) {
  const mark = provider === "pi" || provider === "opencode" ? null : MARKS[provider];
  return (
    <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center">
      {mark}
    </span>
  );
}

interface UsageProvidersProps {
  readonly speak: Speak;
  /** Every provider used in the period, the most used first, those left out among them. */
  readonly providers: readonly Group[];
  readonly without: readonly Provider[];
  readonly measure: Measure;
  readonly onWithout: (without: readonly Provider[]) => void;
}

/** Each provider with its share. Its tick takes it into the page's sums, or leaves it out. */
export function UsageProviders(props: UsageProvidersProps) {
  const { speak, providers, without, measure, onWithout } = props;
  const most = Math.max(0, ...providers.map(({ figures }) => measured(figures, measure)));
  return (
    <ul aria-label={speak.t("usage.providers")} className="flex flex-col gap-1">
      {providers.map(({ of: { provider }, figures }) => {
        const counts = !without.includes(provider);
        const change = (on: boolean) =>
          onWithout(on ? without.filter((one) => one !== provider) : [...without, provider]);
        const name = (
          <span className="flex items-center gap-2">
            <ProviderMark provider={provider} />
            {providerName(speak.t, provider)}
          </span>
        );
        return (
          <li
            key={provider}
            data-provider={provider}
            className="grid min-h-8 grid-cols-[minmax(0,12rem)_minmax(0,1fr)_minmax(6rem,auto)] items-center gap-4"
          >
            <CheckboxField checked={counts} onCheckedChange={change} label={name} />
            <UsageBar share={counts && most > 0 ? measured(figures, measure) / most : 0} />
            <span className="text-end text-small text-ink tabular-nums">
              {measureWords(speak, figures, measure)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
