import { useEffect, useState } from "react";
import type { ProviderId, ToolKey } from "../../../shared/providers.ts";
import type { ToolCheck, ToolSaved } from "../../../shared/tool-calls.ts";
import {
  onlyModels,
  PLACE_MAX,
  type ToolChange,
  type ToolSetup,
  toolSetupOf,
} from "../../../shared/tool-setup.ts";
import type { SettingsState } from "../../use-settings.ts";
import { useWindowReturn } from "./use-installations.ts";

/** A provider's own setup, or the one the person added to it, by its id in `account`. */
export interface SetupRef {
  readonly id: ProviderId;
  readonly account?: string | null | undefined;
}

export const keyOfSetup = ({ id, account }: SetupRef): ToolKey => account ?? id;

/** The part of a change to its tool that names the setup. */
export const namedSetup = ({ id, account }: SetupRef) => ({
  provider: id,
  ...(account ? { setup: account } : {}),
});

/** What became of a change: kept, not kept, or refused by main with the reason. */
export type ToolKept = "failed" | ToolSaved["kind"];

/** What a provider's page needs to show and change how its tool is started, each setup by its key. */
export interface ToolSetups {
  readonly of: (key: ToolKey) => ToolSetup;
  readonly change: (change: ToolChange) => Promise<ToolKept>;
  readonly check: (key: ToolKey) => Promise<ToolCheck>;
  /** The file or folder the person picks, or undefined when they cancel. */
  readonly browse: (kind: "file" | "folder") => Promise<string | undefined>;
  /** Whether what is typed waits for the person to add the account. Omitted, a field saves itself. */
  readonly waits?: true;
}

async function browse(kind: "file" | "folder"): Promise<string | undefined> {
  const picked =
    kind === "file"
      ? await window.applycalm.chooseCodexBinary()
      : await window.applycalm.chooseCodexHome();
  return picked.kind === "chosen" ? picked.path : undefined;
}

const checkTool = (key: ToolKey) => window.applycalm.checkTool(key);

/** Whether Browse gave a path main takes in no change. Main also counts one with ~ written out. */
const isLong = ({ path = "", home = "" }: ToolChange) =>
  path.length > PLACE_MAX || home.length > PLACE_MAX;

/** The saved settings of each tool. `changed` hears of a change that was kept. */
export function useToolSetups(
  { settings, saveWith }: Pick<SettingsState, "settings" | "saveWith">,
  changed: (key: ToolKey) => void,
): ToolSetups {
  const change = async (next: ToolChange): Promise<ToolKept> => {
    if (isLong(next)) return "tooLong";
    let answered: ToolSaved["kind"] = "saved";
    const kept = await saveWith(async () => {
      const answer = await window.applycalm.changeTool(next);
      answered = answer.kind;
      return answer.kind === "saved" ? answer.settings : undefined;
    });
    if (answered !== "saved") return answered;
    if (!kept) return "failed";
    if (!onlyModels(next)) changed(next.setup ?? next.provider);
    return "saved";
  };
  return { of: (key) => toolSetupOf(settings, key), change, check: checkTool, browse };
}

/**
 * What is wrong with the saved fields now, looked at as the page opens, after each change and as
 * the person comes back to the window, as from putting a missing file in its place. The last answer
 * about the setup stays until the next one.
 */
export function useToolCheck(setups: ToolSetups, id: ToolKey): ToolCheck | "failed" | undefined {
  const [found, show] = useState<{ look: string; id: ToolKey; check: ToolCheck | "failed" }>();
  const visit = useWindowReturn(true);
  const { check } = setups;
  const { models: _models, ...fields } = setups.of(id);
  const look = JSON.stringify([fields, visit]);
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
export function useUnreadable(setups: ToolSetups, id: ToolKey): boolean {
  const check = useToolCheck(setups, id);
  return typeof check === "object" && check.unreadable.length > 0;
}
