// The page's calls for the agents outside the app, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import {
  OUTSIDE_CHANNELS,
  type OutsideAgentsBridge,
  parseOutsideAgents,
  parseOutsideAnswered,
  parseOutsideJob,
} from "../shared/outside-agents.ts";
import { done } from "./send.ts";

const hears = (channel: string) => (listener: () => void) => {
  const receive = () => listener();
  ipcRenderer.on(channel, receive);
  return () => ipcRenderer.off(channel, receive);
};

export const outsideBridge: OutsideAgentsBridge = {
  getOutsideAgents: async () => parseOutsideAgents(await ipcRenderer.invoke(OUTSIDE_CHANNELS.get)),
  turnOutsideAgents: (on) => done(OUTSIDE_CHANNELS.turn, on),
  otherOutsidePort: () => done(OUTSIDE_CHANNELS.otherPort),
  revokeOutsideKey: () => done(OUTSIDE_CHANNELS.revoke),
  onOutsideAgentsChanged: hears(OUTSIDE_CHANNELS.changed),
  getOutsideJob: async () => parseOutsideJob(await ipcRenderer.invoke(OUTSIDE_CHANNELS.job)),
  answerOutsideJob: async (answer) =>
    parseOutsideAnswered(await ipcRenderer.invoke(OUTSIDE_CHANNELS.answer, answer)),
  onOutsideJobChanged: hears(OUTSIDE_CHANNELS.jobChanged),
  onOpenOutsideJob: hears(OUTSIDE_CHANNELS.open),
};
