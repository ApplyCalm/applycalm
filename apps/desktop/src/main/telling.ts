// What an application's change sets off beside the page's own reload: a desktop notification when
// it needs the person, and the hold that keeps the computer awake while a turn works.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type BrowserWindow, Notification, powerMonitor, powerSaveBlocker, shell } from "electron";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import { FIND_CHANNELS } from "../shared/find-jobs.ts";
import { FOLLOW_UP_CHANNELS } from "../shared/follow-ups.ts";
import { OUTSIDE_CHANNELS, type OutsideJob } from "../shared/outside-agents.ts";
import { keepsAwake, noticesOf, type Settings } from "../shared/settings.ts";
import { familyTold } from "./family-told.ts";
import { followUpWatch } from "./follow-up-watch.ts";
import { keepAwake } from "./keep-awake.ts";
import { lookNotice, type LookTold } from "./look-notice.ts";
import { type Again, type Banner, type NoticeOptions, type Notices, notices } from "./notices.ts";
import type { JobRuns } from "./job-run.ts";
import { followUpWords, noticeWords, severalWords } from "./notice-words.ts";
import { outsideNotice } from "./outside-notice.ts";
import type { PhoneNotices } from "./phone-notices.ts";
import { closedPhonesIn } from "./phone-telling.ts";
import type { ServedPhones } from "./phones-ipc.ts";
import { type WaitsNow, waitsNow } from "./waits-now.ts";
import type { Workspace } from "./workspace.ts";

// How long after a failed look at an application it runs once more.
const AGAIN_MS = 5000;
// How long a next step may stand before it counts as one that nothing starts.
const STANDS_MS = 3000;
// How long after a notification those that begin to wait too are told of together.
const TOGETHER_MS = 20_000;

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
  /** The turns, once they are served. */
  readonly runs: () => Pick<JobRuns, "anyWorking" | "goingOn" | "line" | "pagesHand"> | undefined;
  /** Phone access, once it is served. */
  readonly phones: () =>
    | Pick<ServedPhones, "on" | "here" | "isHere" | "needs" | "turnedOff">
    | undefined;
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
  /** Tells of `application` as the person puts it aside or takes it back, which is no news to them. */
  readonly rested: (application: number) => void;
  /** Takes what waits as the app starts as seen, so no notification tells of it. */
  readonly seen: () => Promise<void>;
  /** Tells of the follow-up reminders that came due, from the time the page is up. */
  readonly started: () => Promise<void>;
  /** What an application waits on the person for now. */
  readonly waits: WaitsNow;
  /** Follows a choice the person changed in Settings. */
  readonly settingsChanged: () => void;
  /** Tells the page and the person of the job an outside agent suggests now, or that none waits. */
  readonly outsideJob: (job: OutsideJob | undefined) => void;
  /** Tells the person how a look for jobs ended. */
  readonly look: (told: LookTold) => void;
  /** Follows Phone access as it turns on or off, and each phone that comes or goes. */
  readonly phonesTurned: () => void;
  /** Tells a phone whose app is closed, in a build that knows ApplyCalm's own server. */
  readonly phoneNotices: PhoneNotices | undefined;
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

/**
 * The hold that keeps the computer awake while a turn works or a phone may call, which it cannot do
 * to a computer that sleeps.
 */
const awakeFor = ({ settings, runs, phones }: TellingOptions) => {
  const phonesOn = () => phones()?.on() ?? false;
  return keepAwake({
    hold: {
      start: () => powerSaveBlocker.start("prevent-app-suspension"),
      stop: (id) => powerSaveBlocker.stop(id),
    },
    wanted: () => phonesOn() || keepsAwake(settings()),
    working: () => phonesOn() || (runs()?.anyWorking() ?? false),
    later,
  });
};

/** What waits on the person, for the notifications and the phones. */
const waitsIn = (
  { workspace, runs }: TellingOptions,
  gone: Page["gone"],
  changed: (application: number) => void,
) =>
  waitsNow({
    workspace,
    busy: (application) => {
      const now = runs();
      return now?.goingOn(application) === true || now?.line?.atWork(application) === true;
    },
    page: (application) => runs()?.pagesHand(application),
    // By then the app may have closed, with the workspace.
    later: (then) => void setTimeout(() => gone() || then(), STANDS_MS),
    changed,
  });

type Draws = Pick<NoticeOptions, "banner" | "several">;

/** The notifications of what one application or several wait for, in the person's words. */
const drawsIn = ({ text, settings }: TellingOptions, draw: DrawBanner): Draws => ({
  banner: ({ application, sound, role, company, ...waits }, press) =>
    draw({ application, ...noticeWords(text.t, waits, { role, company }) }, sound, press),
  several: (many, sound, press) =>
    draw({ application: undefined, ...severalWords(text.t, many, settings()) }, sound, press),
});

/** Runs a look that failed once more, unless the app closed by then, with the workspace. */
const againIn = (gone: Page["gone"], failed: Again["failed"]): Again => ({
  failed,
  later: (then) => setTimeout(() => void (gone() || then()), AGAIN_MS),
});

type Ways = Pick<NoticeOptions, "mode" | "inFront" | "beep">;

/** How the person wants to be told now, which every notification follows. */
const waysIn = (window: BrowserWindow, settings: TellingOptions["settings"]): Ways => ({
  mode: () => noticesOf(settings()),
  inFront: () => !window.isDestroyed() && window.isVisible() && window.isFocused(),
  beep: () => shell.beep(),
});

/** Tells the page and the person of the jobs agents outside the app suggest. */
function outsideIn({ send }: Page, draw: DrawBanner, options: TellingOptions, ways: Ways) {
  const open = () => {
    options.toFront();
    send(OUTSIDE_CHANNELS.open, null);
  };
  const tell = outsideNotice({ ...ways, draw, t: options.text.t, open });
  return (job: OutsideJob | undefined): void => {
    send(OUTSIDE_CHANNELS.jobChanged, null);
    tell(job);
  };
}

/** Tells the person how a look for jobs ended. A press opens its list. */
const looksIn = ({ send }: Page, draw: DrawBanner, options: TellingOptions, ways: Ways) =>
  lookNotice({
    ...ways,
    draw,
    t: options.text.t,
    settings: options.settings,
    open: (search) => {
      options.toFront();
      send(FIND_CHANNELS.show, String(search));
    },
  });

/** The notifications on this computer of what an application waits for. */
const noticesIn = (
  { send, gone }: Page,
  draw: DrawBanner,
  options: TellingOptions,
  shared: Ways & Again & Pick<Telling, "waits">,
) =>
  notices({
    ...shared,
    workspace: options.workspace,
    ...drawsIn(options, draw),
    together: (then) => void later(() => gone() || then(), TOGETHER_MS),
    open: (application) => {
      options.toFront();
      send(CHANNELS.openApplication, application === undefined ? null : String(application));
    },
    woke: (application) => send(CHANNELS.jobChanged, String(application)),
  });

/** Counts what waits as the app starts as told. */
async function primes(workspace: Workspace, told: Notices): Promise<void> {
  const applications = await workspace(listApplications);
  const atWork = applications.filter(({ status }) => AT_WORK.includes(status));
  await told.prime(atWork.map(({ id }) => id));
}

/** Tells the page in `window`, and the person when it is not in front, what changed. */
export function telling(window: BrowserWindow, options: TellingOptions): Telling {
  const { workspace, settings, draw = systemBanner } = options;
  const gone = () => window.isDestroyed();
  const send: Page["send"] = (channel, about) => {
    if (!gone()) window.webContents.send(channel, about);
  };
  const page = { send, gone };
  const awake = awakeFor(options);
  const waits = waitsIn(options, gone, (application) => changed(application));
  const ways = waysIn(window, settings);
  const again = againIn(gone, options.failed);
  const shared = { ...ways, ...again, waits };
  const told = noticesIn(page, draw, options, shared);
  const closedPhones = closedPhonesIn({ ...options, ...page, ...shared });
  const followUps = followUpsIn(page, draw, options);
  const tell = (application: number) => {
    send(CHANNELS.jobChanged, String(application));
    options.also(application);
    void told.changed(application);
    closedPhones?.changed(application);
  };
  const family = familyTold(workspace, tell, again);
  const changed = (application: number) => {
    tell(application);
    awake();
    void family.changed(application);
    void followUps.look();
  };
  return {
    changed,
    rested: (application) => {
      send(CHANNELS.jobChanged, String(application));
      options.also(application);
      closedPhones?.changed();
    },
    waits,
    seen: async () => {
      await Promise.all([primes(workspace, told), closedPhones?.begin()]);
    },
    started: () => {
      // A timer stands still while the computer sleeps, and the day may have come by then.
      powerMonitor.on("resume", () => void followUps.look());
      // Phone access is served by now, and a status from before the last quit may have to go.
      closedPhones?.changed();
      return followUps.start();
    },
    outsideJob: outsideIn(page, draw, options, ways),
    look: looksIn(page, draw, options, ways),
    phonesTurned: () => {
      awake();
      closedPhones?.changed();
    },
    phoneNotices: closedPhones?.notices,
    settingsChanged: () => {
      options.also();
      closedPhones?.changed();
      awake();
      void followUps.look();
    },
  };
}
