import type { BrowserWindow } from "electron";
import { ToolKeySchema } from "../shared/providers.ts";
import { ShownToolSchema, TOOL_CHANNELS } from "../shared/tool-calls.ts";
import { toolChangeOn } from "../shared/tool-setup.ts";
import { handle } from "./ipc.ts";
import { type NewerServices, newerTools } from "./newer-tool.ts";
import { systemsStandIn } from "./test-run.ts";
import { checkTool, saveTool, type ToolSetupServices } from "./tool-setup.ts";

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
  const newer = newerTools(
    { ...services, pathOf },
    { standIn: systemsStandIn(process.env, APPLYCALM_TEST_BUILD) },
  );
  handle(window, TOOL_CHANNELS.newer, ShownToolSchema, newer);
}
