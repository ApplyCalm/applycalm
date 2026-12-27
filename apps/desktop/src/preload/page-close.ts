// The page's calls for the close of a browser page (shared/page-close.ts).
import { ipcRenderer } from "electron";
import {
  PAGE_CLOSE_CHANNELS,
  type PageCloseBridge,
  parsePageClosed,
  parsePagesKept,
} from "../shared/page-close.ts";

export const pageCloseCalls: PageCloseBridge = {
  getPagesKept: async () => parsePagesKept(await ipcRenderer.invoke(PAGE_CLOSE_CHANNELS.kept)),
  closePage: async (close) =>
    parsePageClosed(await ipcRenderer.invoke(PAGE_CLOSE_CHANNELS.close, close)),
  onPageAnswered: (listener) => {
    const heard = () => listener();
    ipcRenderer.on(PAGE_CLOSE_CHANNELS.answered, heard);
    return () => ipcRenderer.off(PAGE_CLOSE_CHANNELS.answered, heard);
  },
};
