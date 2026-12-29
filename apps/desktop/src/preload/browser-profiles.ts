// The page's calls for the browser's profiles, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import {
  parseProfileChange,
  parseProfileGiven,
  parseProfileId,
  parseProfileKeeps,
  parseProfileRemoved,
  parseProfileUse,
  PROFILE_CHANNELS,
  type ProfilesBridge,
} from "../shared/profile-calls.ts";
import { parseSettings } from "../shared/settings.ts";

export const profilesBridge: ProfilesBridge = {
  addBrowserProfile: async (name) =>
    parseSettings(await ipcRenderer.invoke(PROFILE_CHANNELS.add, { name })),
  renameBrowserProfile: async (profile) =>
    parseSettings(await ipcRenderer.invoke(PROFILE_CHANNELS.rename, profile)),
  chooseBrowserProfile: async (id) =>
    parseSettings(await ipcRenderer.invoke(PROFILE_CHANNELS.choose, id)),
  getProfileUse: async (id) => parseProfileUse(await ipcRenderer.invoke(PROFILE_CHANNELS.use, id)),
  clearBrowserProfile: async (id) =>
    parseProfileKeeps(await ipcRenderer.invoke(PROFILE_CHANNELS.clear, id)),
  removeBrowserProfile: async (id) =>
    parseProfileRemoved(await ipcRenderer.invoke(PROFILE_CHANNELS.remove, id)),
  getProfileOf: async (application) =>
    parseProfileId(await ipcRenderer.invoke(PROFILE_CHANNELS.of, application)),
  getProfileChange: async (application) =>
    parseProfileChange(await ipcRenderer.invoke(PROFILE_CHANNELS.change, application)),
  giveProfile: async (given) =>
    parseProfileGiven(await ipcRenderer.invoke(PROFILE_CHANNELS.give, given)),
};
