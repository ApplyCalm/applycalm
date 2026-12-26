import { CheckboxField, Icon } from "@applycalm/ui";
import { Blocks, Pi } from "lucide-react";
import type { ShownAgent } from "../../../shared/shown-agent.ts";
import { MARKS } from "../../workspace/AgentPicker.tsx";
import { providerName } from "../providers/provider-words.ts";
import { type Group, knownOf, type Measure, measured } from "./figures.ts";
import { UsageBar } from "./UsageBar.tsx";
import { measureWords, type Speak } from "./usage-words.ts";

type Provider = ShownAgent["provider"];

/** The two providers with no mark of their own have the icons the agent picker gives them. */
function markOf(provider: Provider) {
  if (provider === "pi") return <Icon icon={Pi} />;
  return provider === "opencode" ? <Icon icon={Blocks} /> : MARKS[provider];
}

export function ProviderMark({ provider }: { readonly provider: Provider }) {
  return (
    <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center">
      {markOf(provider)}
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
        const known = knownOf(figures, measure);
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
            {known === null ? <span /> : <UsageBar share={counts && most > 0 ? known / most : 0} />}
            <span className="text-end text-small text-ink tabular-nums">
              {measureWords(speak, figures, measure)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
