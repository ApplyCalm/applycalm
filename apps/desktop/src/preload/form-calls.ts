// The preload script's calls for the form of an application: its picture, its tab on show, its page opened again
// once the browser holds it no more, and the fill the person asks for then.
import { parseHandBack } from "@applycalm/core/phone-link/live-tab";
import { ipcRenderer } from "electron";
import { type ApplyCalmBridge, CHANNELS } from "../shared/bridge.ts";
import { parsePictureAddress } from "../shared/job-pictures.ts";
import { FORM_CHANNELS, parseAskedAgain } from "../shared/form-asks.ts";
import { parseFormPress, parseJobPagePress } from "../shared/sent-form.ts";
import { answeredTrue } from "./send.ts";

type Calls = Pick<
  ApplyCalmBridge,
  | "formPicture"
  | "reviewForm"
  | "handBack"
  | "openForm"
  | "openJobPage"
  | "fillAgain"
  | "askSiteAgain"
  | "notArrived"
>;

export const formCalls: Calls = {
  formPicture: async (ask) =>
    parsePictureAddress(await ipcRenderer.invoke(CHANNELS.formPicture, ask)),
  handBack: async (input) => parseHandBack(await ipcRenderer.invoke(CHANNELS.handBack, input)),
  reviewForm: (application) => answeredTrue(CHANNELS.reviewForm, application),
  openForm: async (application) =>
    parseFormPress(await ipcRenderer.invoke(CHANNELS.openForm, application)),
  openJobPage: async (application) =>
    parseJobPagePress(await ipcRenderer.invoke(CHANNELS.openJobPage, application)),
  fillAgain: async (application) =>
    parseFormPress(await ipcRenderer.invoke(CHANNELS.fillAgain, application)),
  askSiteAgain: async (application, way) =>
    parseAskedAgain(
      await ipcRenderer.invoke(FORM_CHANNELS.askSiteAgain, {
        application,
        ...(way === undefined ? {} : { way }),
      }),
    ),
  notArrived: async (application) => {
    await ipcRenderer.invoke(FORM_CHANNELS.notArrived, application);
  },
};
