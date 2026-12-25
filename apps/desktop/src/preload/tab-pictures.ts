// The page's calls for the recordings and for the small view of the agent's tab, which preload.ts gives it with the rest.
import { ipcRenderer, type IpcRendererEvent } from "electron";
import {
  FLOATING_CHANNELS,
  type FloatingBridge,
  parseFloatingPicture,
} from "../shared/floating-tab.ts";
import {
  parseRecordedAddress,
  parseRecordedOf,
  parseRecordedPictures,
  RECORDING_CHANNELS,
  type RecordingBridge,
} from "../shared/recording-calls.ts";
import { done } from "./send.ts";

export const tabPictureCalls: RecordingBridge & FloatingBridge = {
  listRecording: async (application) =>
    parseRecordedPictures(await ipcRenderer.invoke(RECORDING_CHANNELS.list, application)),
  recordedPicture: async (ask) =>
    parseRecordedAddress(await ipcRenderer.invoke(RECORDING_CHANNELS.picture, ask)),
  removeRecording: (application) => done(RECORDING_CHANNELS.remove, application),
  onRecordingChanged: (hear) => {
    const heard = (_event: IpcRendererEvent, application: unknown) =>
      hear(parseRecordedOf(application));
    ipcRenderer.on(RECORDING_CHANNELS.changed, heard);
    return () => ipcRenderer.off(RECORDING_CHANNELS.changed, heard);
  },
  watchFloating: (application) => done(FLOATING_CHANNELS.watch, application),
  floatingSeen: (number) => done(FLOATING_CHANNELS.seen, number),
  onFloatingPicture: (hear) => {
    const heard = (_event: IpcRendererEvent, picture: unknown) =>
      hear(parseFloatingPicture(picture));
    ipcRenderer.on(FLOATING_CHANNELS.picture, heard);
    return () => ipcRenderer.off(FLOATING_CHANNELS.picture, heard);
  },
};
