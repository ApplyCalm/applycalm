import type { BrowserWindow } from "electron";
import { accountOfKey, providerOfKey, type ToolKey, ToolKeySchema } from "../shared/providers.ts";
import {
  ShownToolSchema,
  TOOL_CHANNELS,
  ToolUpdateSchema,
  type ToolUpdating,
} from "../shared/tool-calls.ts";
import { toolChangeOn } from "../shared/tool-setup.ts";
import { handle } from "./ipc.ts";
import { type NewerServices, newestTools, toldNewer } from "./newer-tool.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { checkProvider, savedTool } from "./provider-check.ts";
import { systemsStandIn } from "./test-run.ts";
import { checkTool, saveTool, type ToolSetupServices } from "./tool-setup.ts";
import { toolUpdates } from "./tool-update.ts";
import { appToolsAtWork } from "./tools-at-work.ts";

/** Serves what each provider's page in Settings saves for its tool, one change at a time. */
export function serveToolSetups(
  window: BrowserWindow,
  services: ToolSetupServices & Pick<NewerServices, "installEnv">,
): void {
  const changeHere = toolChangeOn(services.searchRoots.platform);
  handle(window, TOOL_CHANNELS.change, changeHere, (change) =>
    services.tools.saving.inTurn(() => saveTool(services, change)),
  );
  handle(window, TOOL_CHANNELS.check, ToolKeySchema, (key) => checkTool(services, key));
  const pathOf: NewerServices["pathOf"] = (id, account) =>
    services.tools.now().for(account).path(id);
  const newest = newestTools(
    { ...services, pathOf },
    { standIn: systemsStandIn(process.env, APPLYCALM_TEST_BUILD) },
  );
  handle(window, TOOL_CHANNELS.newer, ShownToolSchema, async (shown) =>
    toldNewer(await newest(shown)),
  );
  const versionOf = async (key: ToolKey) => {
    const id = providerOfKey(key);
    if (id === undefined) return "";
    const tools = services.tools.now().for(accountOfKey(key));
    const env = id === "codex" ? tools.placed(id) : services.installEnv;
    const own = savedTool(tools, id);
    return (await checkProvider(PROVIDERS[id], services.searchRoots, env, own)).version;
  };
  const update = toolUpdates(
    { ...services, newest, versionOf, atWork: appToolsAtWork },
    (tool, line) => {
      const updating: ToolUpdating = { tool, line };
      if (!window.isDestroyed()) window.webContents.send(TOOL_CHANNELS.updating, updating);
    },
  );
  handle(window, TOOL_CHANNELS.update, ToolUpdateSchema, update);
}
