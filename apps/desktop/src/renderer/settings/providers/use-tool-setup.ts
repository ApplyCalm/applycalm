import { useEffect, useState } from "react";
import type { ProviderId } from "../../../shared/providers.ts";
import type { ToolCheck } from "../../../shared/tool-calls.ts";
import { type ToolChange, type ToolSetup, toolSetupOf } from "../../../shared/tool-setup.ts";
import type { SettingsState } from "../../use-settings.ts";
import { useWindowReturn } from "./use-installations.ts";

/** What became of a change: kept, not kept, or refused as nothing here can encrypt a value. */
export type ToolKept = "saved" | "failed" | "noEncryption";

/** What a provider's page needs to show and change how its tool is started. */
export interface ToolSetups {
  readonly of: (id: ProviderId) => ToolSetup;
  readonly change: (change: ToolChange) => Promise<ToolKept>;
  readonly check: (id: ProviderId) => Promise<ToolCheck>;
  /** The file or folder the person picks, or undefined when they cancel. */
  readonly browse: (kind: "file" | "folder") => Promise<string | undefined>;
}

async function browse(kind: "file" | "folder"): Promise<string | undefined> {
  const picked =
    kind === "file"
      ? await window.applycalm.chooseCodexBinary()
      : await window.applycalm.chooseCodexHome();
  return picked.kind === "chosen" ? picked.path : undefined;
}

const checkTool = (id: ProviderId) => window.applycalm.checkTool(id);

/** The saved settings of each tool. `changed` hears of a change that was kept. */
export function useToolSetups(
  { settings, saveWith }: Pick<SettingsState, "settings" | "saveWith">,
  changed: (id: ProviderId) => void,
): ToolSetups {
  const change = async (next: ToolChange): Promise<ToolKept> => {
    let refused = false;
    const kept = await saveWith(async () => {
      const answer = await window.applycalm.changeTool(next);
      refused = answer.kind === "noEncryption";
      return answer.kind === "saved" ? answer.settings : undefined;
    });
    if (refused) return "noEncryption";
    if (!kept) return "failed";
    changed(next.provider);
    return "saved";
  };
  return { of: (id) => toolSetupOf(settings, id), change, check: checkTool, browse };
}

/**
 * What is wrong with the saved fields now, looked at as the page opens, after each change and as
 * the person comes back to the window, as from putting a missing file in its place. The last answer
 * about the provider stays until the next one.
 */
export function useToolCheck(setups: ToolSetups, id: ProviderId): ToolCheck | "failed" | undefined {
  const [found, show] = useState<{ look: string; id: ProviderId; check: ToolCheck | "failed" }>();
  const visit = useWindowReturn(true);
  const { check } = setups;
  const look = JSON.stringify([setups.of(id), visit]);
  useEffect(() => {
    let current = true;
    const answered = (answer: ToolCheck | "failed") => {
      if (current) show({ look, id, check: answer });
    };
    check(id).then(answered, (error: unknown) => {
      console.error(error);
      answered("failed");
    });
    return () => {
      current = false;
    };
  }, [check, id, look]);
  return found?.id === id ? found.check : undefined;
}

/** Whether a locked value saved for the tool can't be read, so no start of it works. */
export function useUnreadable(setups: ToolSetups, id: ProviderId): boolean {
  const check = useToolCheck(setups, id);
  return typeof check === "object" && check.unreadable.length > 0;
}
