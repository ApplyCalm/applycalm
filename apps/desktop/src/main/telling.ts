// What an application's change sets off beside the page's own reload: a desktop notification when
// it needs the person, and the hold that keeps the computer awake while a turn works.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type BrowserWindow, Notification, powerSaveBlocker, shell } from "electron";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import { keepsAwake, noticesOf, type Settings } from "../shared/settings.ts";
import { keepAwake } from "./keep-awake.ts";
import { type Banner, type NoticeOptions, notices, type Told } from "./notices.ts";
import { noticeWords } from "./notice-words.ts";
import type { Workspace } from "./workspace.ts";

// How long after a failed check for a notification it runs once more.
const AGAIN_MS = 5000;

/** Draws a notification with these words, and calls `press` when the person presses it. */
export type DrawBanner = (
  notice: { readonly title: string; readonly body: string; readonly application: number },
  sound: boolean,
  press: () => void,
) => Banner;

/** The system's own notification. It takes no keyboard focus until the person presses it. */
const systemBanner: DrawBanner = ({ title, body }, sound, press) => {
  const banner = new Notification({ title, body, silent: !sound });
  banner.on("click", press);
  banner.show();
  return { close: () => banner.close() };
};

export interface TellingOptions {
  readonly workspace: Workspace;
  readonly settings: () => Settings;
  readonly text: i18n;
  /** Whether any application's turn works now. */
  readonly working: () => boolean;
  /** Brings the app's window to the front, as the person's press on a notification asks. */
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
  /** A hidden test run's stand-in for the system's notifications (test-run.ts). */
  readonly draw?: DrawBanner | undefined;
}

export interface Telling {
  /** Tells the page, and the person, that `application` changed. */
  readonly changed: (application: number) => void;
  /** Takes what waits as the app starts as seen, so no notification tells of it. */
  readonly seen: () => Promise<void>;
  /** Follows a choice the person changed in Settings. */
  readonly settingsChanged: () => void;
}

/** Tells the page in `window`, and the person when it is not in front, what changed. */
export function telling(window: BrowserWindow, options: TellingOptions): Telling {
  const { workspace, settings, text, draw = systemBanner } = options;
  const send = (channel: string, application: number) => {
    if (!window.isDestroyed()) window.webContents.send(channel, String(application));
  };
  const awake = keepAwake({
    hold: {
      start: () => powerSaveBlocker.start("prevent-app-suspension"),
      stop: (id) => powerSaveBlocker.stop(id),
    },
    wanted: () => keepsAwake(settings()),
    working: options.working,
    later: (then, ms) => {
      const timer = setTimeout(then, ms);
      return () => clearTimeout(timer);
    },
  });
  const banner: NoticeOptions["banner"] = (
    { application, kind, sound, role, company }: Told,
    press,
  ) => draw({ application, ...noticeWords(text.t, kind, { role, company }) }, sound, press);
  const told = notices({
    workspace,
    mode: () => noticesOf(settings()),
    inFront: () => !window.isDestroyed() && window.isFocused(),
    banner,
    beep: () => shell.beep(),
    open: (application) => {
      options.toFront();
      send(CHANNELS.openApplication, application);
    },
    woke: (application) => send(CHANNELS.jobChanged, application),
    failed: options.failed,
    // By then the app may have closed, with the workspace.
    later: (then) => setTimeout(() => void (window.isDestroyed() || then()), AGAIN_MS),
  });
  return {
    changed: (application) => {
      send(CHANNELS.jobChanged, application);
      awake();
      void told.changed(application);
    },
    seen: async () => {
      const applications = await workspace(listApplications);
      const atWork = applications.filter(({ status }) => AT_WORK.includes(status));
      await told.prime(atWork.map(({ id }) => id));
    },
    settingsChanged: awake,
  };
}
