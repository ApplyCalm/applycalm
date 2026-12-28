// The page's calls for a CV built with the agent, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import {
  BUILD_CHANNELS,
  type BuildBridge,
  parseBuildSent,
  parseBuildState,
  parsePartRead,
} from "../shared/cv-build.ts";
import { answeredTrue, done } from "./send.ts";

export const buildCalls: BuildBridge = {
  getCvBuild: async (from) => parseBuildState(await ipcRenderer.invoke(BUILD_CHANNELS.get, from)),
  startCvBuild: (start) => answeredTrue(BUILD_CHANNELS.start, start),
  readCvPage: async (read) => parsePartRead(await ipcRenderer.invoke(BUILD_CHANNELS.read, read)),
  dropCvPage: (id) => done(BUILD_CHANNELS.drop, id),
  sendCvBuild: async (to) => parseBuildSent(await ipcRenderer.invoke(BUILD_CHANNELS.send, to)),
  askCvBuild: (to) => answeredTrue(BUILD_CHANNELS.ask, to),
  confirmCvBuild: () => done(BUILD_CHANNELS.confirm),
  stopCvBuild: () => done(BUILD_CHANNELS.stop),
  answerCvBuild: (answer) => done(BUILD_CHANNELS.answer, answer),
  backInCvBuild: (at) => done(BUILD_CHANNELS.back, at),
  finishCvBuild: () => done(BUILD_CHANNELS.finish),
  endCvBuild: () => done(BUILD_CHANNELS.end),
  onCvBuildChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(BUILD_CHANNELS.changed, receive);
    return () => ipcRenderer.off(BUILD_CHANNELS.changed, receive);
  },
};
