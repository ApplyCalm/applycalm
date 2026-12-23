// The page's calls for one CV on its page, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import { CV_CHOICE_CHANNELS, type CvChoiceCalls, parseOwnFileAdded } from "../shared/cvs.ts";

export const cvChoiceCalls: CvChoiceCalls = {
  chooseCvTemplate: async (input) => {
    await ipcRenderer.invoke(CV_CHOICE_CHANNELS.chooseCvTemplate, input);
  },
  addCvOwnFile: async (id) =>
    parseOwnFileAdded(await ipcRenderer.invoke(CV_CHOICE_CHANNELS.addCvOwnFile, id)),
  chooseCvSent: async (input) => {
    await ipcRenderer.invoke(CV_CHOICE_CHANNELS.chooseCvSent, input);
  },
  showCvOwnFile: async (id) => {
    await ipcRenderer.invoke(CV_CHOICE_CHANNELS.showCvOwnFile, id);
  },
  removeCv: async (id) => {
    await ipcRenderer.invoke(CV_CHOICE_CHANNELS.removeCv, id);
  },
};
