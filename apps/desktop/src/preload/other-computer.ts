// The page's calls for the other computer whose applications this one opens (preload.ts).
import { ipcRenderer, type IpcRendererEvent } from "electron";
import {
  COMPUTER_CHANNELS,
  type OtherComputerBridge,
  parseComputerAnswer,
  parseComputerChange,
  parseComputerTabs,
  parseOtherComputer,
  parsePairStart,
} from "../shared/other-computer.ts";
import { done, hears } from "./send.ts";

export const otherComputerBridge: OtherComputerBridge = {
  getOtherComputer: async () => parseOtherComputer(await ipcRenderer.invoke(COMPUTER_CHANNELS.get)),
  pairComputer: async (text) =>
    parsePairStart(await ipcRenderer.invoke(COMPUTER_CHANNELS.pair, text)),
  stopPairingComputer: () => done(COMPUTER_CHANNELS.stopPairing),
  callComputerAgain: () => done(COMPUTER_CHANNELS.callAgain),
  forgetComputer: () => done(COMPUTER_CHANNELS.forget),
  askComputer: async (ask) =>
    parseComputerAnswer(await ipcRenderer.invoke(COMPUTER_CHANNELS.ask, ask)),
  tellComputer: (message) => done(COMPUTER_CHANNELS.tell, message),
  computerOutdated: () => done(COMPUTER_CHANNELS.outdated),
  onOtherComputer: hears(COMPUTER_CHANNELS.changed),
  onComputerJob: (listener) => {
    const receive = (_event: IpcRendererEvent, said: unknown) =>
      listener(parseComputerChange(said));
    ipcRenderer.on(COMPUTER_CHANNELS.jobChanged, receive);
    return () => ipcRenderer.off(COMPUTER_CHANNELS.jobChanged, receive);
  },
  onComputerTabs: (listener) => {
    const receive = (_event: IpcRendererEvent, said: unknown) => listener(parseComputerTabs(said));
    ipcRenderer.on(COMPUTER_CHANNELS.tabs, receive);
    return () => ipcRenderer.off(COMPUTER_CHANNELS.tabs, receive);
  },
};
