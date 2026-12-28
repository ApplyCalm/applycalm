// The page's calls for finding jobs (ARCHITECTURE §6.6), which preload.ts gives it with the rest.
import { ipcRenderer, type IpcRendererEvent } from "electron";
import {
  FIND_CHANNELS,
  type FindBridge,
  parseChosenStarted,
  parseLook,
  parseLooks,
  parseLookStarted,
  parsePageShown,
  parseSites,
} from "../shared/find-jobs.ts";
import { parseSearchId } from "../shared/searches.ts";
import { answeredTrue, done } from "./send.ts";

export const findBridge: FindBridge = {
  listLooks: async () => parseLooks(await ipcRenderer.invoke(FIND_CHANNELS.list)),
  getLook: async (search) => parseLook(await ipcRenderer.invoke(FIND_CHANNELS.get, search)),
  addLook: async (look) => parseSearchId(await ipcRenderer.invoke(FIND_CHANNELS.add, look)),
  searchWeb: async (ask) => parseLookStarted(await ipcRenderer.invoke(FIND_CHANNELS.search, ask)),
  openLookPage: async (page) =>
    parsePageShown(await ipcRenderer.invoke(FIND_CHANNELS.openPage, page)),
  holdsLookPage: (page) => answeredTrue(FIND_CHANNELS.holdsPage, page),
  sayNo: (no) => ipcRenderer.invoke(FIND_CHANNELS.sayNo, no),
  dropLookPage: (page) => ipcRenderer.invoke(FIND_CHANNELS.dropPage, page),
  seeLook: (search) => ipcRenderer.invoke(FIND_CHANNELS.seen, search),
  lookHere: async (ask) => parseLookStarted(await ipcRenderer.invoke(FIND_CHANNELS.here, ask)),
  judgeLook: async (search) =>
    parseLookStarted(await ipcRenderer.invoke(FIND_CHANNELS.judge, search)),
  confirmLook: async (search) =>
    parseLookStarted(await ipcRenderer.invoke(FIND_CHANNELS.confirm, search)),
  stopLook: (search) => done(FIND_CHANNELS.stop, search),
  setLookWish: (set) => done(FIND_CHANNELS.setWish, set),
  addLookWish: async (add) =>
    parseLookStarted(await ipcRenderer.invoke(FIND_CHANNELS.addWish, add)),
  setLookFilter: (set) => done(FIND_CHANNELS.setFilter, set),
  openLookJob: (job) => answeredTrue(FIND_CHANNELS.open, job),
  startChosen: async (chosen) =>
    parseChosenStarted(await ipcRenderer.invoke(FIND_CHANNELS.start, chosen)),
  listSites: async () => parseSites(await ipcRenderer.invoke(FIND_CHANNELS.sites)),
  forgetSite: (site) => done(FIND_CHANNELS.forgetSite, site),
  onLooksChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(FIND_CHANNELS.changed, receive);
    return () => ipcRenderer.off(FIND_CHANNELS.changed, receive);
  },
  onShowLook: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseSearchId(raw));
    ipcRenderer.on(FIND_CHANNELS.show, receive);
    return () => ipcRenderer.off(FIND_CHANNELS.show, receive);
  },
};
