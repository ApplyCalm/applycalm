// The page's calls for the recordings, which preload.ts gives it with the rest.
import { ipcRenderer } from "electron";
import {
  parseRecordedAddress,
  parseRecordedPictures,
  RECORDING_CHANNELS,
  type RecordingBridge,
} from "../shared/recording-calls.ts";
import { done } from "./send.ts";

export const tabPictureCalls: RecordingBridge = {
  listRecording: async (application) =>
    parseRecordedPictures(await ipcRenderer.invoke(RECORDING_CHANNELS.list, application)),
  recordedPicture: async (ask) =>
    parseRecordedAddress(await ipcRenderer.invoke(RECORDING_CHANNELS.picture, ask)),
  removeRecording: (application) => done(RECORDING_CHANNELS.remove, application),
};
