import type { OpenCodeChoice, PiEffort, SettingsChange } from "../../../shared/settings.ts";
import type { SettingsState } from "../../use-settings.ts";

/** Each choice of a model on `account`'s page makes that setup the one Settings runs. */
export function agentChoices(
  { settings, choose }: Pick<SettingsState, "settings" | "choose">,
  account: string | undefined,
) {
  const pick = (change: SettingsChange) =>
    choose({ ...change, ...(account === undefined ? {} : { agentSetup: account }) });
  return {
    piModel: settings.piModel,
    piEffort: settings.piEffort,
    onPi: (piModel: string, piEffort?: PiEffort) =>
      pick({ piModel, ...(piEffort ? { piEffort } : {}) }),
    cliModel: settings.cliModel,
    cliEffort: settings.cliEffort,
    onCli: (cliModel: string, cliEffort?: string) =>
      pick({ cliModel, ...(cliEffort ? { cliEffort } : {}) }),
    openCode: settings.openCode,
    onOpenCode: (openCode: OpenCodeChoice) => pick({ openCode }),
  };
}
