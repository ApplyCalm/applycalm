// What an application's change sets off beside the page's own reload: a desktop notification when
// it needs the person, and the hold that keeps the computer awake while a turn works.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type BrowserWindow, Notification, powerMonitor, powerSaveBlocker, shell } from "electron";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import { FOLLOW_UP_CHANNELS } from "../shared/follow-ups.ts";
import { keepsAwake, noticesOf, type Settings } from "../shared/settings.ts";
import { familyTold } from "./family-told.ts";
import { followUpWatch } from "./follow-up-watch.ts";
import { keepAwake } from "./keep-awake.ts";
import { type Banner, type NoticeOptions, notices, type Told } from "./notices.ts";
import { followUpWords, noticeWords } from "./notice-words.ts";
import type { Workspace } from "./workspace.ts";

// How long after a failed check for a notification it runs once more.
const AGAIN_MS = 5000;

/** What a notification says. One about several applications names none of them. */
export interface Notice {
  readonly title: string;
  readonly body: string;
  readonly application: number | undefined;
}

/**
 * Draws a notification with these words. It calls `press` when the person presses it, and `failed`
 * when the system says it could not show it, which Linux never says.
 */
export type DrawBanner = (
  notice: Notice,
  sound: boolean,
  press: () => void,
  failed?: () => void,
) => Banner;

/** The system's own notification. It takes no keyboard focus until the person presses it. */
const systemBanner: DrawBanner = ({ title, body }, sound, press, failed) => {
  const banner = new Notification({ title, body, silent: !sound });
  banner.on("click", press);
  if (failed !== undefined) banner.on("failed", failed);
  banner.show();
  return { close: () => banner.close() };
};

export interface TellingOptions {
  readonly workspace: Workspace;
  readonly settings: () => Settings;
  readonly text: i18n;
  /** Whether any application's turn works now. */
  readonly working: () => boolean;
  /** Whether a phone may call at any time, which it cannot do to a computer that sleeps. */
  readonly phonesOn: () => boolean;
  /** Brings the app's window to the front, as the person's press on a notification asks. */
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
  /**
   * Tells what else follows that `application` changed, or else a choice in Settings: the phones
   * connected now and the applications that wait for a usage limit's reset.
   */
  readonly also: (application?: number) => void;
  /** A hidden test run's stand-in for the system's notifications (test-run.ts). */
  readonly draw?: DrawBanner | undefined;
}

export interface Telling {
  /** Tells the page, and the person, that `application` changed. */
  readonly changed: (application: number) => void;
  /** Takes what waits as the app starts as seen, so no notification tells of it. */
  readonly seen: () => Promise<void>;
  /** Tells of the follow-up reminders that came due, from the time the page is up. */
  readonly started: () => Promise<void>;
  /** Follows a choice the person changed in Settings. */
  readonly settingsChanged: () => void;
  /** Keeps the computer awake for the phones from now on, or no more. */
  readonly phonesTurned: () => void;
}

const later = (then: () => unknown, ms: number) => {
  const timer = setTimeout(then, ms);
  return () => clearTimeout(timer);
};

interface Page {
  readonly send: (channel: string, about: string | null) => void;
  readonly gone: () => boolean;
}

/** The follow-up reminders of the page, which a press on one opens. */
const followUpsIn = ({ send, gone }: Page, draw: DrawBanner, options: TellingOptions) =>
  followUpWatch({
    ...options,
    banner: (about, sound, press, failed) => {
      const application = about.length === 1 ? about[0] : undefined;
      const words = followUpWords(options.text.t, about.length, options.settings());
      return draw({ application, ...words }, sound, press, failed);
    },
    beep: () => shell.beep(),
    open: (application) => {
      options.toFront();
      send(FOLLOW_UP_CHANNELS.open, application === undefined ? null : String(application));
    },
    due: (application) => send(CHANNELS.jobChanged, String(application)),
    gone,
    later,
  });

/** Keeps the computer awake while a turn works, where Settings says so, or a phone may call. */
const awakeFor = ({ phonesOn, settings, working }: TellingOptions) =>
  keepAwake({
    hold: {
      start: () => powerSaveBlocker.start("prevent-app-suspension"),
      stop: (id) => powerSaveBlocker.stop(id),
    },
    wanted: () => phonesOn() || keepsAwake(settings()),
    working: () => phonesOn() || working(),
    later,
  });

/** Tells the page in `window`, and the person when it is not in front, what changed. */
export function telling(window: BrowserWindow, options: TellingOptions): Telling {
  const { workspace, settings, text, draw = systemBanner } = options;
  const gone = () => window.isDestroyed();
  const send: Page["send"] = (channel, about) => {
    if (!window.isDestroyed()) window.webContents.send(channel, about);
  };
  const awake = awakeFor(options);
  const banner: NoticeOptions["banner"] = (
    { application, sound, role, company, ...waits }: Told,
    press,
  ) => draw({ application, ...noticeWords(text.t, waits, { role, company }) }, sound, press);
  const told = notices({
    workspace,
    mode: () => noticesOf(settings()),
    inFront: () => !window.isDestroyed() && window.isVisible() && window.isFocused(),
    banner,
    beep: () => shell.beep(),
    open: (application) => {
      options.toFront();
      send(CHANNELS.openApplication, String(application));
    },
    woke: (application) => send(CHANNELS.jobChanged, String(application)),
    failed: options.failed,
    // By then the app may have closed, with the workspace.
    later: (then) => setTimeout(() => void (window.isDestroyed() || then()), AGAIN_MS),
  });
  const followUps = followUpsIn({ send, gone }, draw, options);
  const tell = (application: number) => {
    send(CHANNELS.jobChanged, String(application));
    options.also(application);
    void told.changed(application);
  };
  const family = familyTold(workspace, tell);
  return {
    changed: (application) => {
      tell(application);
      awake();
      family.changed(application).catch(options.failed);
      void followUps.look();
    },
    seen: async () => {
      const applications = await workspace(listApplications);
      const atWork = applications.filter(({ status }) => AT_WORK.includes(status));
      await told.prime(atWork.map(({ id }) => id));
    },
    started: () => {
      // A timer stands still while the computer sleeps, and the day may have come by then.
      powerMonitor.on("resume", () => void followUps.look());
      return followUps.start();
    },
    phonesTurned: awake,
    settingsChanged: () => {
      options.also();
      awake();
      void followUps.look();
    },
  };
}
