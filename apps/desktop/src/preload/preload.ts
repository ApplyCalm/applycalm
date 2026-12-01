// Runs in the page's sandbox before the page. It hands the page two calls and nothing else.
import { contextBridge, ipcRenderer } from "electron";
import { CHANNELS, type ApplyCalmBridge } from "../shared/bridge.ts";
import { parseSettings } from "../shared/settings.ts";

const bridge: ApplyCalmBridge = {
  getSettings: async () => parseSettings(await ipcRenderer.invoke(CHANNELS.getSettings)),
  setSettings: async (settings) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.setSettings, settings)),
};

contextBridge.exposeInMainWorld("applycalm", bridge);
