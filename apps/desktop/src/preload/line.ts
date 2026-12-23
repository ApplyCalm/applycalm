// The page's calls for the line of applications that wait, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import { LINE_CHANNELS, type LineBridge, parseWaitingLine } from "../shared/waiting-line.ts";

export const lineBridge: LineBridge = {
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
