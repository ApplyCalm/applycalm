// The page's calls for the app's own update, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { APP_UPDATE_CHANNELS, type AppUpdateBridge, parseAppUpdate } from "../shared/app-update.ts";
import { answeredTrue, done, hears } from "./send.ts";

export const appUpdateBridge: AppUpdateBridge = {
  getAppUpdate: async () => parseAppUpdate(await ipcRenderer.invoke(APP_UPDATE_CHANNELS.get)),
  checkAppUpdate: () => done(APP_UPDATE_CHANNELS.check),
  downloadAppUpdate: () => done(APP_UPDATE_CHANNELS.download),
  restartToUpdate: () => done(APP_UPDATE_CHANNELS.restart),
  openAppRelease: () => answeredTrue(APP_UPDATE_CHANNELS.openRelease),
  onAppUpdateChanged: hears(APP_UPDATE_CHANNELS.changed),
  onShowAppUpdate: hears(APP_UPDATE_CHANNELS.show),
};
