// The person's own list of each provider's models, where the agent menu and Settings read it.
import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { createContext, useEffect, useSyncExternalStore } from "react";
import type { CustomModel } from "../shared/custom-models.ts";
import type { Agent } from "../shared/job.ts";
import type { MenuModels, MenuSource } from "../shared/menu-models.ts";
import type { ToolKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { setupsOf } from "../shared/setups.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
import type { SettingsState } from "./use-settings.ts";

/** The models the person typed, which no provider lists by itself. */
interface TypedModels {
  readonly customOf: (key: ToolKey) => readonly CustomModel[];
  /** Whether the person typed `model` for any setup of the provider. */
  readonly isCustom: (source: MenuSource, model: string) => boolean;
}

const NO_MODELS: readonly CustomModel[] = [];

export function typedModels(settings: Settings): TypedModels {
  const customOf = (key: ToolKey) => toolSetupOf(settings, key).models ?? NO_MODELS;
  return {
    customOf,
    isCustom: (source, model) => {
      const provider = source === "openCode" ? "opencode" : source;
      const keys = [provider, ...setupsOf(settings, provider).map(({ id }) => id)];
      return keys.some((key) => customOf(key).some(({ id }) => id === model));
    },
  };
}

interface MenuModelsState extends TypedModels {
  readonly entries: readonly MenuModels[];
  /** The model Settings names for new applications, by its provider. Empty for Codex's own. */
  readonly defaults: ReadonlyMap<string, string>;
  /** Saves what `edit` makes of a provider's entry, as it is saved by then. Answers whether it was kept. */
  readonly change: (
    source: MenuSource,
    edit: (entry: MenuModels) => MenuModels,
  ) => Promise<boolean>;
}

export const MenuModelsContext = createContext<MenuModelsState>({
  entries: [],
  defaults: new Map(),
  customOf: () => NO_MODELS,
  isCustom: () => false,
  change: () => {
    throw new Error("The agent menu's models are changed outside the app's root");
  },
});

/** The entry of `source`, which says nothing while the person changed nothing of it. */
export const entryOf = (
  entries: readonly MenuModels[] | undefined,
  source: MenuSource,
): MenuModels =>
  entries?.find((entry) => entry.source === source) ?? { source, hidden: [], order: [] };

/** The change of a provider's entry, saved with `saveWith`. */
export const menuChange =
  ({ saveWith }: Pick<SettingsState, "saveWith">): MenuModelsState["change"] =>
  (source, edit) =>
    saveWith(({ menuModels }) =>
      window.applycalm.changeSettings({ menuModels: edit(entryOf(menuModels, source)) }),
    );

/** A Codex model saved before another agent was chosen is no default, as `runAgent` leaves it out. */
export function defaultModels(settings: Settings): ReadonlyMap<string, string> {
  const { codexModel, piModel, openCode, cliModel } = settings;
  const cli = cliProviders.find((provider) => cliModel?.startsWith(`${provider}/`));
  const named = [
    ["pi", piModel],
    ["openCode", openCode?.model],
    [cli ?? "", cliModel],
    ["codex", codexModel],
  ] as const;
  for (const [source, model] of named) if (model !== undefined) return new Map([[source, model]]);
  return new Map();
}

// Settings stands over the application whose menu it changes, and marks the model that one runs.
let shown: Agent | undefined;
const hearers = new Set<() => void>();
const show = (agent: Agent | undefined) => {
  shown = agent;
  for (const hear of hearers) hear();
};

/** Tells Settings which agent the application on the page runs. */
export function useShownAgent(agent: Agent): void {
  useEffect(() => {
    show(agent);
    return () => show(undefined);
  }, [agent]);
}

const subscribe = (hear: () => void) => {
  hearers.add(hear);
  return () => void hearers.delete(hear);
};

/** The agent of the application on the page, or of the one behind Settings. */
export const useAgentInUse = (): Agent | undefined => useSyncExternalStore(subscribe, () => shown);
