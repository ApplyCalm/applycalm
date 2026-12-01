// Runs in the page's sandbox before the page. It hands the page two calls and nothing else.
import { contextBridge, ipcRenderer } from "electron";
import { CHANNELS, type ApplyCalmBridge } from "../shared/bridge.ts";
import { parseLoadedSettings, parseSettings } from "../shared/settings.ts";

const bridge: ApplyCalmBridge = {
  getSettings: async () => parseLoadedSettings(await ipcRenderer.invoke(CHANNELS.getSettings)),
  changeSettings: async (change) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.changeSettings, change)),
};

contextBridge.exposeInMainWorld("applycalm", bridge);
