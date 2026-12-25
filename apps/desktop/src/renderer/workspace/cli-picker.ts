// The picker's models of the providers whose own command line tool ApplyCalm runs. Each tool on this
// computer is in the picker with no step before it, as in T3 Code, until the person takes it out.
import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import type { Agent } from "../../shared/job.ts";
import { cliOf } from "../../shared/settings.ts";
import { useCliFound, useCliModels } from "../settings/providers/cli-models.ts";
import type { PickChoice } from "./AgentTraits.tsx";
import type { FavoriteModel } from "./model-favorites.ts";
import type { ModelProps, Source } from "./picker-models.ts";

export function useCliPicker(props: ModelProps, open: boolean) {
  const found = useCliFound(!props.settingsOpen);
  const kept = [props.agent.cli, cliOf(props.cliModel)];
  const offered = (id: CliProvider) => found.includes(id) && !props.offMenu?.includes(id);
  const providers = cliProviders.filter((id) => offered(id) || kept.includes(id));
  // The button names the model in use, so its provider's list is read while the picker is closed.
  const read = open ? providers : providers.filter((id) => id === props.agent.cli);
  return { providers, ...useCliModels(read, !props.settingsOpen) };
}

export type CliPicker = ReturnType<typeof useCliPicker>;

/** What the person sees of a provider in its own tab. No other tab waits for it. */
export function cliStatus(view: string, { providers, viewOf, waiting, retry }: CliPicker) {
  const provider = providers.find((id) => id === view);
  if (!provider) return undefined;
  const catalog = viewOf(provider);
  const state = catalog === "loading" ? catalog : catalog.state;
  return { provider, state, waiting: waiting(provider), retry: () => retry(provider) };
}

/**
 * The providers with no models to pick, whose own tabs say why, whether a list is on
 * its way, and the name of the model in use.
 */
export function cliNotes({ cli, model }: Agent, { providers, viewOf }: CliPicker) {
  const cliNotReady = providers.filter((id) => {
    const catalog = viewOf(id);
    return catalog !== "loading" && catalog.state !== "models";
  });
  const cliReading = providers.some((id) => viewOf(id) === "loading");
  const current = cli ? viewOf(cli) : "loading";
  const listed = current === "loading" ? [] : current.models;
  return { cliNotReady, cliReading, cliModelName: listed.find(({ id }) => id === model)?.name };
}

type CliSource = Source & { readonly id: CliProvider };

export const isCliSource = (source: Source): source is CliSource => source.kind === "cli";

export function cliChoices(
  source: CliSource,
  props: ModelProps,
  cli: CliPicker,
  favorites: readonly FavoriteModel[],
): PickChoice[] {
  const catalog = cli.viewOf(source.id);
  const listed = catalog === "loading" ? [] : catalog.models;
  const names = new Map(listed.map(({ id, name }) => [id, name]));
  const configured = cliOf(props.cliModel) === source.id ? props.cliModel : undefined;
  const inUse = [configured, props.agent.cli === source.id ? props.agent.model : null];
  const saved = favorites.flatMap((entry) => (entry.source === source.id ? [entry.model] : []));
  return [...new Set([...inUse, ...names.keys(), ...saved])].flatMap((value) =>
    value
      ? [
          {
            value,
            label: names.get(value) ?? value.slice(source.id.length + 1),
            alias: value,
            fromCodex: true,
            unavailable: !names.has(value) && !inUse.includes(value),
          },
        ]
      : [],
  );
}
