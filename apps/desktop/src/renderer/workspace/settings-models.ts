import type { Agent } from "../../shared/job.ts";
import { colourOf } from "../../shared/account-look.ts";
import { type CodexAccount, type Settings } from "../../shared/settings.ts";
import { isSettings } from "../settings/sections.ts";
import type { ModelProps } from "./picker-models.ts";

const NO_ACCOUNTS: readonly CodexAccount[] = [];

/** The accounts and providers Settings has, as the agent picker and the box's "@" menu read them. */
export const settingsModels = (agent: Agent, settings: Settings) =>
  ({
    settingsOpen: isSettings(location.hash.slice(1)),
    agent,
    piInPicker: settings.piInPicker,
    directInPicker: settings.directInPicker,
    offMenu: settings.offMenu,
    piModel: settings.piModel,
    directModel: settings.openCode?.source === "direct" ? settings.openCode.model : undefined,
    cliModel: settings.cliModel,
    accounts: settings.codexAccounts ?? NO_ACCOUNTS,
    ownColour: colourOf(settings.ownCodex),
  }) satisfies ModelProps;
