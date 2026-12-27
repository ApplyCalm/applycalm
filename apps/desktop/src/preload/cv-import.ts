// The page's calls for the CV import, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import { type ApplyCalmBridge, CHANNELS } from "../shared/bridge.ts";
import { parseCvFileRows } from "../shared/import.ts";
import { parseFindResult, parseSaveResult } from "../shared/import-review.ts";
import {
  IMPORT_CHANNELS,
  type ImportBridge,
  parseImportState,
  parseImportStatus,
} from "../shared/import-state.ts";
import { done } from "./send.ts";

type ImportCalls = ImportBridge &
  Pick<
    ApplyCalmBridge,
    | "startCvImport"
    | "chooseCvFiles"
    | "addCvFiles"
    | "removeCvFile"
    | "findCvEntries"
    | "confirmCodexProvider"
    | "stopCvImport"
    | "saveCvImport"
  >;

export const importCalls: ImportCalls = {
  openCvImport: async (application) =>
    parseImportState(await ipcRenderer.invoke(IMPORT_CHANNELS.open, application)),
  keepCvImportField: async (field) => {
    await ipcRenderer.invoke(IMPORT_CHANNELS.keep, field);
  },
  getCvImportStatus: async () =>
    parseImportStatus(await ipcRenderer.invoke(IMPORT_CHANNELS.status)),
  onCvImportChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(IMPORT_CHANNELS.changed, receive);
    return () => ipcRenderer.off(IMPORT_CHANNELS.changed, receive);
  },
  startCvImport: (from) => done(CHANNELS.startCvImport, from),
  chooseCvFiles: async () => parseCvFileRows(await ipcRenderer.invoke(CHANNELS.chooseCvFiles)),
  addCvFiles: async (to, files) =>
    parseCvFileRows(await ipcRenderer.invoke(CHANNELS.addCvFiles, { to, files })),
  removeCvFile: async (id) => parseCvFileRows(await ipcRenderer.invoke(CHANNELS.removeCvFile, id)),
  findCvEntries: async (to) =>
    parseFindResult(await ipcRenderer.invoke(CHANNELS.findCvEntries, to)),
  confirmCodexProvider: async () =>
    parseFindResult(await ipcRenderer.invoke(CHANNELS.confirmCodexProvider)),
  stopCvImport: () => done(CHANNELS.stopCvImport),
  saveCvImport: async (input) =>
    parseSaveResult(await ipcRenderer.invoke(CHANNELS.saveCvImport, input)),
};
