// Serves the app's own update (ARCHITECTURE §9; rule 26): Settings' About, the sidebar's line and
// the item of the app's menu.
import { join } from "node:path";
import { app, type BrowserWindow, dialog } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { APP_UPDATE_CHANNELS, type AppUpdate, RELEASES } from "../shared/app-update.ts";
import { choicesOf } from "../shared/choices.ts";
import { withoutJobLinks } from "../shared/job-link.ts";
import type { Settings } from "../shared/settings.ts";
import { dailyLook, LOOK_AGAIN_MS, ownUpdate } from "./app-update.ts";
import { updateEngine } from "./app-updater.ts";
import type { KeptImport } from "./cv-import-kept.ts";
import type { ServedFinds } from "./find-ipc.ts";
import { handle } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import { opened } from "./open-link.ts";
import { quitInto } from "./quit.ts";
import { menuUpdates } from "./show-menu.ts";
import { updateFeed } from "./test-run.ts";
import { updateAsk } from "./update-ask.ts";
import { updateNote } from "./update-note.ts";
import { inAppImage, whoInstalls } from "./update-place.ts";
import { hide } from "./window-close.ts";

// The first look waits until the start is over.
const FIRST_LOOK_MS = APPLYCALM_TEST_BUILD ? 0 : 15_000;
// macOS checks the new app's signature before it takes it, which takes seconds. Past this it failed.
const INSTALL_MS = 2 * 60_000;

export interface UpdateServed extends Pick<KeptImport, "loses" | "settled"> {
  readonly settings: () => Settings;
  readonly jobs: () => Pick<JobRuns, "line"> | undefined;
  readonly finds: () => Pick<ServedFinds, "looks"> | undefined;
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
}

const feed = updateFeed(process.env, APPLYCALM_TEST_BUILD);

function installsHere(): AppUpdate["installs"] {
  if (APPLYCALM_TEST_BUILD) return feed === undefined ? "nobody" : "app";
  return whoInstalls(APPLYCALM_UPDATES, process);
}

/** Ends the app and installs `engine`'s download. This version starts again when that fails. */
function leaveWith(engine: ReturnType<typeof updateEngine>, window: BrowserWindow): void {
  let back = false;
  const again = () => {
    if (back) return;
    back = true;
    const { env, execPath: program } = process;
    const execPath = (inAppImage(env, program) && env["APPIMAGE"]) || program;
    app.relaunch({ execPath, args: withoutJobLinks(process.argv.slice(1)) });
    app.exit(0);
  };
  quitInto(() => {
    // All that keeps what the person does has ended by now, and a Mac installs for a while yet.
    if (!window.isDestroyed()) hide(window);
    // The new version can start before this one is gone, and must not take it for a second copy.
    app.releaseSingleInstanceLock();
    setTimeout(again, INSTALL_MS);
    engine.install(again).catch(again);
  });
}

/** Looks a while after the start and then each day, where the person lets the app look. */
function looksDaily(look: () => Promise<boolean>, { settings, failed }: UpdateServed): void {
  const turn = dailyLook(look, () => choicesOf(settings()).toolVersions);
  const next = () => void turn().catch(failed);
  setTimeout(next, FIRST_LOOK_MS);
  setInterval(next, LOOK_AGAIN_MS);
}

export function serveAppUpdate(window: BrowserWindow, text: i18n, served: UpdateServed): void {
  const { settings, jobs, finds, loses, settled, toFront, failed } = served;
  const tell = (channel: string) => {
    if (!window.isDestroyed()) window.webContents.send(channel);
  };
  const agreed = async () => {
    await settled();
    const line = await jobs()?.line?.view();
    const ends = {
      working: line?.running.length ?? 0,
      looks: finds()?.looks() ?? false,
      pages: line?.pages ?? 0,
      loses: loses(),
    };
    const box = updateAsk(text, settings(), ends);
    return box === undefined || (await dialog.showMessageBox(window, box)).response === 1;
  };
  const engine = updateEngine(feed);
  const update = ownUpdate({
    current: app.getVersion(),
    installs: installsHere(),
    engine,
    note: updateNote(join(app.getPath("userData"), "app-update")),
    now: () => new Date(),
    agreed,
    leave: () => leaveWith(engine, window),
    changed: () => tell(APP_UPDATE_CHANNELS.changed),
  });
  handle(window, APP_UPDATE_CHANNELS.get, Schema.Undefined, update.view);
  handle(window, APP_UPDATE_CHANNELS.check, Schema.Undefined, update.check);
  handle(window, APP_UPDATE_CHANNELS.download, Schema.Undefined, update.download);
  handle(window, APP_UPDATE_CHANNELS.restart, Schema.Undefined, update.restart);
  handle(window, APP_UPDATE_CHANNELS.openRelease, Schema.Undefined, () => {
    const { step } = update.view();
    return opened("version" in step ? `${RELEASES}/tag/v${step.version}` : RELEASES);
  });
  if (update.view().installs === "nobody") return;
  menuUpdates(text, () => {
    toFront();
    tell(APP_UPDATE_CHANNELS.show);
    void update.check();
  });
  void update.started().catch(failed);
  looksDaily(update.look, served);
}
