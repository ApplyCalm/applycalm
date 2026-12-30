// electron-updater, the one part that reaches the releases on GitHub. It loads on the first look, so
// a start does not wait for it. It neither downloads nor installs by itself.
import type { AppUpdater } from "electron-updater";
import { isVersion } from "../shared/app-update.ts";
import type { UpdateEngine } from "./app-update.ts";
import { updaterOf } from "./update-place.ts";

// The updater sends a random number of its own for each installation, by which GitHub's log could
// tell one from another. ApplyCalm rolls out in no steps, so every installation sends this one.
const NOBODYS_ID = "00000000-0000-4000-8000-000000000000";

export interface AppUpdaterEngine extends UpdateEngine {
  /** Installs what was downloaded, ends the app and starts it again, or tells why it can't. */
  readonly install: (failed: (error: unknown) => void) => Promise<void>;
}

/** This copy's updater, or in a test the one that takes `feed`, a settings file of its own. */
async function updaterFor(feed: string | undefined): Promise<AppUpdater> {
  const [library, { UpdateRequests }] = await Promise.all([
    import("electron-updater"),
    import("./update-requests.ts"),
  ]);
  const updater = new library[feed === undefined ? updaterOf(process) : "AppImageUpdater"]();
  if (feed !== undefined) updater.updateConfigPath = feed;
  updater.logger = null;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.disableDifferentialDownload = true;
  updater.requestHeaders = { "x-user-staging-id": NOBODYS_ID };
  return Object.assign(updater, { httpExecutor: new UpdateRequests() });
}

const whole = (percent: number) => Math.min(100, Math.max(0, Math.floor(percent)));

export function updateEngine(feed?: string): AppUpdaterEngine {
  let made: Promise<AppUpdater> | undefined;
  const updater = () => (made ??= updaterFor(feed));
  return {
    newest: async () => {
      const found = await (await updater()).checkForUpdates();
      if (found === null) throw new Error("This copy can't look for a newer version");
      if (!found.isUpdateAvailable) return undefined;
      const { version } = found.updateInfo;
      if (!isVersion(version)) throw new Error("The release names no version");
      return version;
    },
    download: async (told) => {
      const from = await updater();
      const heard = ({ percent }: { readonly percent: number }) => told(whole(percent));
      from.on("download-progress", heard);
      try {
        await from.downloadUpdate();
      } finally {
        from.off("download-progress", heard);
      }
    },
    install: async (failed) => {
      const from = await updater();
      from.on("error", failed);
      from.quitAndInstall(true, true);
    },
  };
}
