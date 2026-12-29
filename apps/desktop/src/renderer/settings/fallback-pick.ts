import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";

/**
 * Saves the fallback agent that `after` makes of the settings every save before it left. Answers
 * false where it makes none, as the part picked was for an agent that is another by now.
 */
export async function pickFallback(
  saveWith: SettingsState["saveWith"],
  after: (latest: Settings) => Agent | undefined,
  calls: Pick<ApplyCalmBridge, "changeSettings"> = window.applycalm,
): Promise<boolean> {
  let taken = false;
  const kept = await saveWith(async (latest) => {
    const fallback = after(latest);
    taken = fallback !== undefined;
    return fallback && calls.changeSettings({ fallback });
  });
  if (!kept) throw new Error("The fallback agent was not saved.");
  return taken;
}
