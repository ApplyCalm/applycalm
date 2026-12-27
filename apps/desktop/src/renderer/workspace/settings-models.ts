import type { Agent } from "../../shared/job.ts";
import { colourOf } from "../../shared/account-look.ts";
import { defaultAgent } from "../../shared/fallback.ts";
import { type CodexAccount, type Settings } from "../../shared/settings.ts";
import { isSettings } from "../settings/sections.ts";
import type { ModelProps } from "./picker-models.ts";

const NO_ACCOUNTS: readonly CodexAccount[] = [];

/** The accounts and providers Settings has, as the agent picker and the box's "@" menu read them. */
export const settingsModels = (agent: Agent, settings: Settings, sticky = false) =>
  ({
    usual: sticky ? defaultAgent(settings) : undefined,
    settingsOpen: isSettings(location.hash.slice(1)),
    agent,
    piInPicker: settings.piInPicker,
    directInPicker: settings.directInPicker,
    offMenu: settings.offMenu,
    piModel: settings.piModel,
    directModel: settings.openCode?.source === "direct" ? settings.openCode.model : undefined,
    cliModel: settings.cliModel,
    agentSetup: defaultAgent(settings).account ?? undefined,
    accounts: settings.codexAccounts ?? NO_ACCOUNTS,
    setups: settings.setups,
    ownColour: colourOf(settings.ownCodex),
    ownColours: settings.ownColours,
  }) satisfies ModelProps;
