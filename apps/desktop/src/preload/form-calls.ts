// The preload script's calls for the form of an application: its picture, its tab on show, its page opened again
// once the browser holds it no more, and the fill the person asks for then.
import { ipcRenderer } from "electron";
import { type ApplyCalmBridge, CHANNELS } from "../shared/bridge.ts";
import { parsePictureAddress } from "../shared/job-pictures.ts";
import { answeredTrue } from "./send.ts";

type Calls = Pick<ApplyCalmBridge, "formPicture" | "reviewForm" | "openForm" | "fillAgain">;

export const formCalls: Calls = {
  formPicture: async (ask) =>
    parsePictureAddress(await ipcRenderer.invoke(CHANNELS.formPicture, ask)),
  reviewForm: (application) => answeredTrue(CHANNELS.reviewForm, application),
  openForm: (application) => answeredTrue(CHANNELS.openForm, application),
  fillAgain: (application) => answeredTrue(CHANNELS.fillAgain, application),
};
