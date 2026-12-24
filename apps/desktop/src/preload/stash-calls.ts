// The preload script's calls for the messages the person put aside.
import { ipcRenderer } from "electron";
import { parseStash, STASH_CHANNELS, type StashCalls } from "../shared/message-stash.ts";

export const stashCalls: StashCalls = {
  stashedMessages: async (application) =>
    parseStash(await ipcRenderer.invoke(STASH_CHANNELS.read, application)),
  putMessageAside: async (draft) => parseStash(await ipcRenderer.invoke(STASH_CHANNELS.put, draft)),
  dropStashed: async (of) => parseStash(await ipcRenderer.invoke(STASH_CHANNELS.drop, of)),
};
