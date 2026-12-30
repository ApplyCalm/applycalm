// What the start reads before the app's window opens, and what refuses it (ARCHITECTURE §9).
import { join } from "node:path";
import { app } from "electron";
import type { Language } from "../shared/settings.ts";
import { keepSignIns } from "./kept-sign-ins.ts";
import { keepToPolicy } from "./managed-policy.ts";
import { keepPrivate } from "./private-folder.ts";
import { needSandbox } from "./sandbox.ts";
import { settingsKeeper } from "./settings-store.ts";
import { startSettings } from "./setup-due.ts";

/**
 * The saved settings, once this system and this build may open the data folder, and what an
 * organisation set in `policyFile`. `known` hears the person's language as soon as it is read.
 */
export async function readAtStart(
  policyFile: string | undefined,
  known: (language: Language) => void,
) {
  const { platform } = process;
  // Beside the workspace, the data folder holds the settings, the tab's sign-ins and the runs.
  keepPrivate(app.getPath("userData"));
  const file = join(app.getPath("userData"), "settings.json");
  const loaded = await startSettings(file, app.getPreferredSystemLanguages());
  // Read first, so the box of a start refused below is in the person's language.
  known(loaded.settings.language);
  needSandbox({ platform, switchedOff: app.commandLine.hasSwitch("no-sandbox") });
  keepSignIns(app.getPath("userData"), { platform, encrypts: APPLYCALM_ENCRYPTS_COOKIES });
  const policy = await keepToPolicy(policyFile);
  return { loaded, policy, settings: settingsKeeper(file, loaded.settings) };
}
