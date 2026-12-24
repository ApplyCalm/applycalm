// The page's calls for the usage limits, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { LIMIT_CHANNELS, type LimitBridge, parseLimits } from "../shared/limits.ts";

export const limitBridge: LimitBridge = {
  getLimits: async () => parseLimits(await ipcRenderer.invoke(LIMIT_CHANNELS.get)),
  waitForReset: async (application) =>
    (await ipcRenderer.invoke(LIMIT_CHANNELS.wait, application)) === true,
  callOffWait: async (application) => {
    await ipcRenderer.invoke(LIMIT_CHANNELS.callOff, application);
  },
};
