// The page's calls for what the person's AI used, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { parseUsage, USAGE_CHANNELS, type UsageBridge } from "../shared/usage.ts";

export const usageBridge: UsageBridge = {
  getUsage: async (from) => parseUsage(await ipcRenderer.invoke(USAGE_CHANNELS.get, from)),
  keepUsageFor: async (days) => {
    await ipcRenderer.invoke(USAGE_CHANNELS.keepFor, days);
  },
  clearUsage: async () => {
    await ipcRenderer.invoke(USAGE_CHANNELS.clear);
  },
  setUsagePrice: async (price) => {
    await ipcRenderer.invoke(USAGE_CHANNELS.setPrice, price);
  },
  dropUsagePrice: async (of) => {
    await ipcRenderer.invoke(USAGE_CHANNELS.dropPrice, of);
  },
  onUsageChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(USAGE_CHANNELS.changed, receive);
    return () => ipcRenderer.off(USAGE_CHANNELS.changed, receive);
  },
};
