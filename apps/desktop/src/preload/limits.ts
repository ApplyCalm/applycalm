// The page's calls for the usage limits, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { LIMIT_CHANNELS, type LimitBridge, parseLimits, parseStandIn } from "../shared/limits.ts";
import { done, hears } from "./send.ts";

export const limitBridge: LimitBridge = {
  getLimits: async () => parseLimits(await ipcRenderer.invoke(LIMIT_CHANNELS.get)),
  waitForReset: async (ask) => (await ipcRenderer.invoke(LIMIT_CHANNELS.wait, ask)) === true,
  callOffWait: (application) => done(LIMIT_CHANNELS.callOff, application),
  standIn: async (ask) => parseStandIn(await ipcRenderer.invoke(LIMIT_CHANNELS.standIn, ask)),
  goOnWith: async (ask) => (await ipcRenderer.invoke(LIMIT_CHANNELS.goOnWith, ask)) === true,
  fallbackShares: async () => (await ipcRenderer.invoke(LIMIT_CHANNELS.fallbackShares)) === true,
  onLimitsChanged: hears(LIMIT_CHANNELS.changed),
};
