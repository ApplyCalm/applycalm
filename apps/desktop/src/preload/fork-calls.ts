// The preload script's calls for the applications kept for one job (shared/forks.ts).
import { ipcRenderer } from "electron";
import { FORK_CHANNELS, type ForkCalls, parseMade, parseOrigin } from "../shared/forks.ts";

export const forkCalls: ForkCalls = {
  forkApplication: async (application) =>
    parseMade(await ipcRenderer.invoke(FORK_CHANNELS.forkApplication, application)),
  goOnPast: async (ask) => {
    await ipcRenderer.invoke(FORK_CHANNELS.goOnPast, ask);
  },
  chooseAnotherCv: async (application) => {
    await ipcRenderer.invoke(FORK_CHANNELS.chooseAnotherCv, application);
  },
  bringCvBack: async (fork) =>
    parseOrigin(await ipcRenderer.invoke(FORK_CHANNELS.bringCvBack, fork)),
  keepOwnCv: async (application) => {
    await ipcRenderer.invoke(FORK_CHANNELS.keepOwnCv, application);
  },
};
