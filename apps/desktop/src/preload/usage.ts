// The page's calls for what the person's AI used, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { parseUsage, USAGE_CHANNELS, type UsageBridge } from "../shared/usage.ts";
import { done, hears } from "./send.ts";

export const usageBridge: UsageBridge = {
  getUsage: async (from) => parseUsage(await ipcRenderer.invoke(USAGE_CHANNELS.get, from)),
  keepUsageFor: (days) => done(USAGE_CHANNELS.keepFor, days),
  clearUsage: () => done(USAGE_CHANNELS.clear),
  setUsagePrice: (price) => done(USAGE_CHANNELS.setPrice, price),
  dropUsagePrice: (of) => done(USAGE_CHANNELS.dropPrice, of),
  onUsageChanged: hears(USAGE_CHANNELS.changed),
};
