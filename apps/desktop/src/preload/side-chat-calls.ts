// The preload script's calls for an application's side chat.
import { ipcRenderer, type IpcRendererEvent } from "electron";
import { parseApplicationId } from "../shared/job.ts";
import {
  parseSideAsked,
  parseSideChat,
  SIDE_CHANNELS,
  type SideChatCalls,
} from "../shared/side-chat.ts";
import { done } from "./send.ts";

export const sideChatCalls: SideChatCalls = {
  sideChat: async (application) =>
    parseSideChat(await ipcRenderer.invoke(SIDE_CHANNELS.read, application)),
  askSideChat: async (ask) => parseSideAsked(await ipcRenderer.invoke(SIDE_CHANNELS.ask, ask)),
  stopSideChat: (stop) => done(SIDE_CHANNELS.stop, stop),
  clearSideChat: (application) => done(SIDE_CHANNELS.clear, application),
  onSideChatChanged: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseApplicationId(raw));
    ipcRenderer.on(SIDE_CHANNELS.changed, receive);
    return () => ipcRenderer.off(SIDE_CHANNELS.changed, receive);
  },
};
