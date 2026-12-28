// The picker's models of the providers whose own command line tool ApplyCalm runs. Each tool on this
// computer is in the picker with no step before it, as in T3 Code, until the person takes it out.
import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import type { Agent } from "../../shared/job.ts";
import type { ToolKey } from "../../shared/providers.ts";
import { useGivenNames } from "../custom-models.ts";
import { cliOf } from "../../shared/settings.ts";
import { useCliFound, useCliModels } from "../settings/providers/cli-models.ts";
import type { PickChoice } from "./AgentTraits.tsx";
import type { FavoriteModel } from "./model-favorites.ts";
import { sourceOf } from "./pending-picks.ts";
import type { ModelProps } from "./picker-models.ts";
import { cliOfSource, keyOf, keysOf, setupOf } from "./sources.ts";

export function useCliPicker(props: ModelProps, open: boolean) {
  const { agent } = props;
  const found = useCliFound(!props.settingsOpen);
  const kept = [agent.cli, cliOf(props.cliModel)];
  const offered = (id: CliProvider) => found.includes(id) && !props.offMenu?.includes(id);
  const providers = cliProviders.filter((id) => offered(id) || kept.includes(id));
  const keys = providers.flatMap((id) => keysOf(props, id));
  // The button names the model in use, so its setup's list is read while the picker is closed.
  const read = open ? keys : keys.filter((key) => key === sourceOf(agent));
  const givenName = useGivenNames();
  return { providers, keys, givenName, ...useCliModels(read, !props.settingsOpen) };
}

export type CliPicker = ReturnType<typeof useCliPicker>;

/** What the person sees of a setup in its own tab. No other tab waits for it. */
export function cliStatus(view: string, { keys, viewOf, waiting, retry }: CliPicker) {
  const provider = cliOfSource(view);
  if (provider === undefined || !keys.includes(view)) return undefined;
  const catalog = viewOf(view);
  const state = catalog === "loading" ? catalog : catalog.state;
  const account = setupOf(view);
  return { provider, account, state, waiting: waiting(view), retry: () => retry(view) };
}

/**
 * The setups with no models to pick, whose own tabs say why, whether a list is on
 * its way, and the name of the model in use.
 */
export function cliNotes(
  agent: Agent,
  { keys, viewOf, givenName }: Pick<CliPicker, "keys" | "viewOf" | "givenName">,
) {
  const cliNotReady: readonly ToolKey[] = keys.filter((key) => {
    const catalog = viewOf(key);
    return catalog !== "loading" && catalog.state !== "models";
  });
  const cliReading = keys.some((key) => viewOf(key) === "loading");
  const current = agent.cli ? viewOf(sourceOf(agent)) : "loading";
  const listed = current === "loading" ? [] : current.models;
  return {
    cliNotReady,
    cliReading,
    modelName:
      givenName(keyOf(sourceOf(agent)), agent.model) ??
      listed.find(({ id }) => id === agent.model)?.name,
  };
}

/** Claude Code's pointer at its own default, which is no model, so T3 Code leaves it out as well. */
const POINTER = "claude/default";

export function cliChoices(
  source: string,
  props: ModelProps,
  { viewOf }: Pick<CliPicker, "viewOf">,
  favorites: readonly FavoriteModel[],
): PickChoice[] {
  const catalog = viewOf(source);
  const listed = catalog === "loading" ? [] : catalog.models;
  const names = new Map(listed.map(({ id, name }) => [id, name]));
  const starts = (props.agentSetup ?? cliOf(props.cliModel)) === source;
  const inUse = [
    starts ? props.cliModel : undefined,
    sourceOf(props.agent) === source ? props.agent.model : null,
  ];
  const saved = favorites.flatMap((entry) => (entry.source === source ? [entry.model] : []));
  const prefix = `${cliOfSource(source) ?? ""}/`;
  const offered = [...names.keys()].filter((id) => id !== POINTER);
  return [...new Set([...inUse, ...offered, ...saved])].flatMap((value) =>
    value
      ? [
          {
            value,
            label: names.get(value) ?? value.slice(prefix.length),
            alias: value,
            fromCodex: true,
            unavailable: !names.has(value) && !inUse.includes(value),
          },
        ]
      : [],
  );
}
