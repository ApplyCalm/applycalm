// IPC handlers for Settings' Phones: Phone access, a phone that asks and the phones allowed
// (rule 26; docs/ARCHITECTURE.md §8).
import { watchTab } from "@applycalm/browser-engine/pictures";
import { Place } from "@applycalm/core/phone-link/messages";
import { SetNotices } from "@applycalm/core/phone-link/notices";
import { PhoneRenamed } from "@applycalm/core/phone-link/phone-name";
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { app, type BrowserWindow } from "electron";
import { hostname } from "node:os";
import { Schema } from "effect";
import { AnswerPhoneSchema, PHONE_CHANNELS, PhoneIdSchema } from "../shared/phones.ts";
import type { ServedBrowser } from "./browser.ts";
import type { ServedImport } from "./cv-import-ipc.ts";
import type { ServedFinds } from "./find-ipc.ts";
import { handle, handlePhone } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import { opened } from "./open-link.ts";
import { ownServer } from "./own-server.ts";
import { PhoneAccess, type PhoneAccessOptions } from "./phone-access.ts";
import { phoneAddresses } from "./phone-addresses.ts";
import {
  callsListed,
  CONFIRM_PLACE,
  phoneCalls,
  RENAME_PHONE,
  SET_NOTICES,
} from "./phone-calls.ts";
import { PhoneLive } from "./phone-live.ts";
import type { PhoneNotices } from "./phone-notices.ts";
import { anyOwnSetup } from "./run-settings.ts";
import { hostOf } from "./test-run.ts";

interface PhonesOptions extends Pick<
  PhoneAccessOptions,
  "workspace" | "settings" | "failed" | "waits"
> {
  /** The addresses a test gives in place of this computer's own. */
  readonly addresses: (() => readonly string[]) | undefined;
  /** Tells a phone whose app is closed, in a build that knows ApplyCalm's own server. */
  readonly notices: PhoneNotices | undefined;
  /** Hears that Phone access may be on or off now. */
  readonly turned: () => void;
  /** The searches for jobs, once they are served. */
  readonly finds: () => Pick<ServedFinds, "newJobs" | "phonesChanged"> | undefined;
  /** The import of a CV, once it is served. */
  readonly imports: () => Pick<ServedImport, "cvImport" | "phonesChanged"> | undefined;
  readonly browser: Pick<ServedBrowser, "liveTabs">;
  readonly runs: Pick<JobRuns, "tabActivity" | "takeControl" | "ownSetupWorks" | "line">;
}

/** Which phone may touch the live tab, by the tabs, the turns and the settings of this app. */
const liveOf = ({ browser, runs, settings }: PhonesOptions) =>
  new PhoneLive({
    ...browser.liveTabs,
    activity: runs.tabActivity,
    takeControl: runs.takeControl,
    ownSetup: () => anyOwnSetup(settings.current()) || runs.ownSetupWorks(),
    watchTab,
  });

export interface ServedPhones extends Pick<
  PhoneAccess,
  "allowed" | "isHere" | "needs" | "tabsChanged" | "listChanged"
> {
  /** Tells the phones that `application` changed, or else the settings. */
  readonly jobChanged: (application?: number) => void;
  /** Whether Phone access is on now. */
  readonly on: () => boolean;
  /** Whether the person turned it off, which is not so while the app starts or quits. */
  readonly turnedOff: () => boolean;
  /** Whether a phone has its app open now. */
  readonly here: () => boolean;
  /** Sends every phone away as the app quits. */
  readonly quit: () => Promise<void>;
}

/** What only a phone asks, each for itself. */
function servePhonesAlone(access: PhoneAccess, notices: PhoneNotices | undefined): void {
  handlePhone(RENAME_PHONE, PhoneRenamed, (given, asker) => access.rename(given, asker));
  handlePhone(CONFIRM_PLACE, Place, (place, asker) => access.confirmPlace(place, asker));
  if (notices !== undefined)
    handlePhone(SET_NOTICES, SetNotices, (given, asker) => notices.set(given, asker));
}

/** Listens for phones when the person had Phone access on. Every call it lists is served by then. */
export function servePhones(window: BrowserWindow, options: PhonesOptions): ServedPhones {
  const { workspace, settings, failed, waits, addresses, turned, finds, notices } = options;
  const { line } = options.runs;
  const access = new PhoneAccess({
    data: app.getPath("userData"),
    host: hostOf(process.env, APPLYCALM_TEST_BUILD, hostname()),
    workspace,
    settings,
    failed,
    makeCall: (call, caller) => phoneCalls.make(call, caller, { workspace, waits }),
    live: liveOf(options),
    waits,
    newJobs: async () => finds()?.newJobs(),
    cvImport: () => options.imports()?.cvImport(),
    line: async () => line?.view(),
    removed: async (phone) => {
      await Promise.all([line?.leaveOf(phone), notices?.sweep()]);
    },
    calls: callsListed(notices !== undefined),
    notices: async () => (await notices?.standing()) ?? new Map(),
    server: ownServer(),
    addresses: addresses ?? phoneAddresses,
    changed: () => {
      turned();
      finds()?.phonesChanged();
      options.imports()?.phonesChanged();
      if (!window.isDestroyed()) window.webContents.send(PHONE_CHANNELS.phonesChanged);
    },
  });
  handle(window, PHONE_CHANNELS.getPhones, Schema.Undefined, () => access.view());
  handle(window, PHONE_CHANNELS.turnPhoneAccess, Schema.Boolean, (on) => access.turn(on));
  handle(window, PHONE_CHANNELS.turnPhonesAway, Schema.Boolean, (on) => access.throughServer(on));
  handle(window, PHONE_CHANNELS.otherPhonePort, Schema.Undefined, () => access.otherPort());
  handle(window, PHONE_CHANNELS.showPhoneCode, Schema.Undefined, () => access.showCode());
  handle(window, PHONE_CHANNELS.stopPairing, Schema.Undefined, () => access.stopPairing());
  handle(window, PHONE_CHANNELS.answerPhone, AnswerPhoneSchema, ({ ask, allow }) =>
    access.answer(ask, allow),
  );
  handle(window, PHONE_CHANNELS.removePhone, PhoneIdSchema, (phone) =>
    access.remove(Number(phone)),
  );
  handle(window, PHONE_CHANNELS.openTailscalePage, Schema.Undefined, () =>
    opened(TAILSCALE_PAGES.computer),
  );
  servePhonesAlone(access, notices);
  void access.start().catch(failed);
  return {
    on: () => access.on,
    turnedOff: () => access.turnedOff,
    here: () => access.anyHere,
    jobChanged: (application) =>
      application === undefined ? access.tabsChanged() : access.jobChanged(application),
    allowed: (phone) => access.allowed(phone),
    isHere: (phone) => access.isHere(phone),
    needs: () => access.needs(),
    tabsChanged: () => access.tabsChanged(),
    listChanged: () => access.listChanged(),
    quit: () => access.quit(),
  };
}
