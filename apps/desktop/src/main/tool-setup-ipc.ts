import type { BrowserWindow } from "electron";
import { ProviderIdSchema } from "../shared/providers.ts";
import { TOOL_CHANNELS } from "../shared/tool-calls.ts";
import { toolChangeOn } from "../shared/tool-setup.ts";
import { handle } from "./ipc.ts";
import { checkTool, saveTool, type ToolSetupServices } from "./tool-setup.ts";

/** Serves what each provider's page in Settings saves for its tool, one change at a time. */
export function serveToolSetups(window: BrowserWindow, services: ToolSetupServices): void {
  const changeHere = toolChangeOn(services.searchRoots.platform);
  handle(window, TOOL_CHANNELS.change, changeHere, (change) =>
    services.tools.saving.inTurn(() => saveTool(services, change)),
  );
  handle(window, TOOL_CHANNELS.check, ProviderIdSchema, (id) => checkTool(services, id));
}
