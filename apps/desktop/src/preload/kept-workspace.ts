// The page's calls about a damaged workspace that ApplyCalm keeps, which preload.ts gives it with
// the rest.
import { ipcRenderer } from "electron";
import { KEPT_CHANNELS, type KeptWorkspaceCalls, parseKeptWorkspace } from "../shared/backup.ts";
import { done } from "./send.ts";

export const keptWorkspaceCalls: KeptWorkspaceCalls = {
  getKeptWorkspace: async () =>
    parseKeptWorkspace(await ipcRenderer.invoke(KEPT_CHANNELS.get)) ?? undefined,
  showKeptWorkspace: () => done(KEPT_CHANNELS.show),
  putKeptWorkspaceAway: () => done(KEPT_CHANNELS.putAway),
};
