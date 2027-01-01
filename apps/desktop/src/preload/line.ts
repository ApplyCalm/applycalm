// The page's calls for the line of applications that wait, for the usage limits, for another computer
// of the person's, for the agents outside the app, for what the AI used, for a problem report and for
// the app's own update, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import type { LimitBridge } from "../shared/limits.ts";
import type { OtherComputerBridge } from "../shared/other-computer.ts";
import type { OutsideAgentsBridge } from "../shared/outside-agents.ts";
import type { ProblemBridge } from "../shared/problem-report.ts";
import {
  LINE_CHANNELS,
  type LineBridge,
  parseLineStart,
  parseWaitingLine,
} from "../shared/waiting-line.ts";
import type { UsageBridge } from "../shared/usage.ts";
import type { AppUpdateBridge } from "../shared/app-update.ts";
import { appUpdateBridge } from "./app-update.ts";
import { limitBridge } from "./limits.ts";
import { otherComputerBridge } from "./other-computer.ts";
import { outsideBridge } from "./outside-agents.ts";
import { problemBridge } from "./problem-report.ts";
import { usageBridge } from "./usage.ts";

export const lineBridge: LineBridge &
  LimitBridge &
  OtherComputerBridge &
  OutsideAgentsBridge &
  UsageBridge &
  ProblemBridge &
  AppUpdateBridge = {
  ...appUpdateBridge,
  ...limitBridge,
  ...otherComputerBridge,
  ...outsideBridge,
  ...usageBridge,
  ...problemBridge,
  getLine: async () => parseWaitingLine(await ipcRenderer.invoke(LINE_CHANNELS.get)),
  moveInLine: async (move) => {
    await ipcRenderer.invoke(LINE_CHANNELS.move, move);
  },
  leaveLine: async (application) => {
    await ipcRenderer.invoke(LINE_CHANNELS.leave, application);
  },
  startWaiting: async (application) =>
    parseLineStart(await ipcRenderer.invoke(LINE_CHANNELS.start, application)),
  goOnWithLine: async () => {
    await ipcRenderer.invoke(LINE_CHANNELS.goOn);
  },
};
