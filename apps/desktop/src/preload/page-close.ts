// The page's calls for the close of a first tab's page (shared/page-close.ts).
import { ipcRenderer } from "electron";
import {
  PAGE_CLOSE_CHANNELS,
  type PageCloseBridge,
  parsePageClosed,
  parsePageKept,
} from "../shared/page-close.ts";

export const pageCloseCalls: PageCloseBridge = {
  getPageKept: async (tab) =>
    parsePageKept(await ipcRenderer.invoke(PAGE_CLOSE_CHANNELS.kept, tab)),
  closePage: async (close) =>
    parsePageClosed(await ipcRenderer.invoke(PAGE_CLOSE_CHANNELS.close, close)),
};
