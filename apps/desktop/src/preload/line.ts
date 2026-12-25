// The page's calls for the line of applications that wait, for the usage limits and for the agents
// outside the app, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import type { LimitBridge } from "../shared/limits.ts";
import type { OutsideAgentsBridge } from "../shared/outside-agents.ts";
import { LINE_CHANNELS, type LineBridge, parseWaitingLine } from "../shared/waiting-line.ts";
import { limitBridge } from "./limits.ts";
import { outsideBridge } from "./outside-agents.ts";

export const lineBridge: LineBridge & LimitBridge & OutsideAgentsBridge = {
  ...limitBridge,
  ...outsideBridge,
  getLine: async () => parseWaitingLine(await ipcRenderer.invoke(LINE_CHANNELS.get)),
  moveInLine: async (move) => {
    await ipcRenderer.invoke(LINE_CHANNELS.move, move);
  },
  leaveLine: async (application) => {
    await ipcRenderer.invoke(LINE_CHANNELS.leave, application);
  },
  startWaiting: async (application) =>
    (await ipcRenderer.invoke(LINE_CHANNELS.start, application)) === true,
  goOnWithLine: async () => {
    await ipcRenderer.invoke(LINE_CHANNELS.goOn);
  },
};
