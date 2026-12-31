// The page's calls for the providers' checks and what the last ones said, which preload.ts gives it with the rest.
import { ipcRenderer, type IpcRendererEvent } from "electron";
import { type ApplyCalmBridge, CHANNELS } from "../shared/bridge.ts";
import {
  KNOWN_CHANNELS,
  type KnownProvidersBridge,
  parseKnownProviders,
} from "../shared/known-providers.ts";
import { parseProvidersOverview } from "../shared/providers.ts";
import { parseSettings } from "../shared/settings.ts";
import { parseSetupAdded, SETUP_CHANNELS, type SetupBridge } from "../shared/setup-calls.ts";
import {
  parseNewerAnswer,
  parseToolCheck,
  parseToolSaved,
  parseToolUpdated,
  parseToolUpdating,
  TOOL_CHANNELS,
  type ToolSetupBridge,
} from "../shared/tool-calls.ts";
import { parseCollectorAnswer, TEST_COLLECTOR, type TracesBridge } from "../shared/traces.ts";
import { parseCountsToday, USE_TODAY, type UseCountsBridge } from "../shared/use-counts.ts";

export const providerCalls: Pick<ApplyCalmBridge, "getProviders"> &
  KnownProvidersBridge &
  ToolSetupBridge &
  SetupBridge &
  TracesBridge &
  UseCountsBridge = {
  getProviders: async (only) =>
    parseProvidersOverview(await ipcRenderer.invoke(CHANNELS.getProviders, only)),
  getKnownProviders: async () => parseKnownProviders(await ipcRenderer.invoke(KNOWN_CHANNELS.get)),
  onKnownProviders: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseKnownProviders(raw));
    ipcRenderer.on(KNOWN_CHANNELS.changed, receive);
    return () => ipcRenderer.off(KNOWN_CHANNELS.changed, receive);
  },
  changeTool: async (change) =>
    parseToolSaved(await ipcRenderer.invoke(TOOL_CHANNELS.change, change)),
  testCollector: async (address) =>
    parseCollectorAnswer(await ipcRenderer.invoke(TEST_COLLECTOR, address)),
  countsToday: async () => parseCountsToday(await ipcRenderer.invoke(USE_TODAY)),
  checkTool: async (id) => parseToolCheck(await ipcRenderer.invoke(TOOL_CHANNELS.check, id)),
  newerTool: async (shown) =>
    parseNewerAnswer(await ipcRenderer.invoke(TOOL_CHANNELS.newer, shown)),
  updateTool: async (update) =>
    parseToolUpdated(await ipcRenderer.invoke(TOOL_CHANNELS.update, update)),
  onToolUpdating: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseToolUpdating(raw));
    ipcRenderer.on(TOOL_CHANNELS.updating, receive);
    return () => ipcRenderer.off(TOOL_CHANNELS.updating, receive);
  },
  addSetup: async (add) => parseSetupAdded(await ipcRenderer.invoke(SETUP_CHANNELS.add, add)),
  changeSetupLook: async (look) =>
    parseSettings(await ipcRenderer.invoke(SETUP_CHANNELS.look, look)),
  removeSetup: async (id) => parseSettings(await ipcRenderer.invoke(SETUP_CHANNELS.remove, id)),
};
