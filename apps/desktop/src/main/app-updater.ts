// electron-updater, the one part that reaches the releases on GitHub. It loads on the first look, so
// a start does not wait for it. It neither downloads nor installs by itself.
import type { AppUpdater } from "electron-updater";
import { isVersion } from "../shared/app-update.ts";
import type { UpdateEngine } from "./app-update.ts";
import { stallWatch, within } from "./update-limits.ts";

// The updater sends a random number of its own for each installation, by which GitHub's log could
// tell one from another. ApplyCalm rolls out in no steps, so every installation sends this one.
const NOBODYS_ID = "00000000-0000-4000-8000-000000000000";

// A question waits this long for its answer, and a download this long for its next piece.
const QUIET_MS = APPLYCALM_TEST_BUILD ? 5_000 : 60_000;

export interface AppUpdaterEngine extends UpdateEngine {
  /** Installs what was downloaded, ends the app and starts it again, or tells why it can't. */
  readonly install: (failed: (error: unknown) => void) => Promise<void>;
}

/**
 * The updater of this system, or in a test the one that takes `feed`, a settings file of its own.
 * The library's own pick would install a .deb with the administrator's password.
 */
async function updaterFor(feed: string | undefined): Promise<AppUpdater> {
  const { AppImageUpdater, MacUpdater, NsisUpdater } = await import("electron-updater");
  const system = feed === undefined ? process.platform : "linux";
  const native = () => (system === "darwin" ? new MacUpdater() : new NsisUpdater());
  const updater = system === "linux" ? new AppImageUpdater() : native();
  if (feed !== undefined) updater.updateConfigPath = feed;
  updater.logger = null;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.disableDifferentialDownload = true;
  updater.requestHeaders = { "x-user-staging-id": NOBODYS_ID };
  // A proxy that asks for a password hears that there is none, or its request would wait for good.
  updater.on("login", (_proxy, answer) => Reflect.apply(answer, undefined, []));
  return updater;
}

const whole = (percent: number) => Math.min(100, Math.max(0, Math.floor(percent)));

export function updateEngine(feed?: string): AppUpdaterEngine {
  let made: Promise<AppUpdater> | undefined;
  const updater = () => (made ??= updaterFor(feed));
  return {
    newest: async () => {
      const asked = (await updater()).checkForUpdates();
      const found = await within(QUIET_MS, asked).catch((error: unknown) => {
        // The library shares a question that hangs with the next one, so that one gets a new updater.
        made = undefined;
        throw error;
      });
      if (found === null) throw new Error("This copy can't look for a newer version");
      if (!found.isUpdateAvailable) return undefined;
      const { version } = found.updateInfo;
      if (!isVersion(version)) throw new Error("The release names no version");
      return version;
    },
    download: async (told) => {
      const from = await updater();
      const { CancellationToken } = await import("electron-updater");
      const token = new CancellationToken();
      const watch = stallWatch(QUIET_MS, () => token.cancel());
      const heard = ({ percent }: { readonly percent: number }) => {
        watch.moved();
        told(whole(percent));
      };
      from.on("download-progress", heard);
      try {
        await from.downloadUpdate(token);
      } finally {
        watch.end();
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
