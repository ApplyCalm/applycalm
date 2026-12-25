// The page's calls for the usage limits, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { LIMIT_CHANNELS, type LimitBridge, parseLimits } from "../shared/limits.ts";

export const limitBridge: LimitBridge = {
  getLimits: async () => parseLimits(await ipcRenderer.invoke(LIMIT_CHANNELS.get)),
  waitForReset: async (ask) => (await ipcRenderer.invoke(LIMIT_CHANNELS.wait, ask)) === true,
  callOffWait: async (application) => {
    await ipcRenderer.invoke(LIMIT_CHANNELS.callOff, application);
  },
  onLimitsChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(LIMIT_CHANNELS.changed, receive);
    return () => ipcRenderer.off(LIMIT_CHANNELS.changed, receive);
  },
};
