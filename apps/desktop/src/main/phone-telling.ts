// What a phone gets while its app is closed, its notifications (phone-notices.ts) and its lock screen
// (phone-lock-screens.ts), with the clock, the windows and the network of this app. A build that was
// given no address of ApplyCalm's own server has none.
import { app, net, powerMonitor } from "electron";
import { PHONE_CHANNELS } from "../shared/phones.ts";
import type { Settings } from "../shared/settings.ts";
import { PhoneLockScreens } from "./phone-lock-screens.ts";
import { PhoneNotices, type PhoneNoticesOptions } from "./phone-notices.ts";
import type { ServedPhones } from "./phones-ipc.ts";
import { passerOn, passerToLockScreen } from "./server-notices.ts";
import { serverOf } from "./test-run.ts";

// How long after their last key or click the person counts as gone from the computer.
const IDLE_SECONDS = 60;

interface TellsPhones extends Pick<
  PhoneNoticesOptions,
  "workspace" | "waits" | "text" | "failed" | "later"
> {
  /** Phone access, once it is served. */
  readonly phones: () => Pick<ServedPhones, "on" | "here" | "isHere" | "needs"> | undefined;
  readonly settings: () => Settings;
  /** Whether the person has the app's window in front. */
  readonly inFront: () => boolean;
  readonly send: (channel: string, about: null) => void;
  readonly gone: () => boolean;
}

// The app's own page goes the same way, through a proxy that the computer's system names.
const throughChromium = (input: string | URL | Request, init?: RequestInit) =>
  net.fetch(input instanceof URL ? input.href : input, init);

export interface ClosedPhones {
  readonly notices: PhoneNotices;
  /** Reads how to reach the phones as the app starts. */
  readonly begin: () => Promise<void>;
  /** Tells of a change of `application`, or else of a phone or of what works. */
  readonly changed: (application?: number) => void;
}

export function closedPhonesIn(options: TellsPhones): ClosedPhones | undefined {
  const { phones, inFront, gone, send, settings, failed } = options;
  const address = serverOf(process.env, APPLYCALM_TEST_BUILD, APPLYCALM_SERVER);
  if (address === undefined) return undefined;
  const server = { address, version: app.getVersion(), fetch: throughChromium };
  const after = (then: () => void, ms: number) => void setTimeout(() => gone() || then(), ms);
  const notices = new PhoneNotices({
    ...options,
    data: app.getPath("userData"),
    passOn: passerOn(server),
    phonesOn: () => phones()?.on() ?? false,
    sees: () =>
      phones()?.here() === true ||
      (inFront() && powerMonitor.getSystemIdleState(IDLE_SECONDS) === "active"),
    after,
    changed: () => send(PHONE_CHANNELS.phonesChanged, null),
  });
  const lockScreens = new PhoneLockScreens({
    notices,
    server: passerToLockScreen(server),
    phones,
    // The choice itself, as a quit ends Phone access and leaves the lock screen as it is.
    phonesOn: () => settings().phones?.on === true,
    after,
    failed,
  });
  return {
    notices,
    begin: async () => {
      await notices.begin();
      lockScreens.changed();
    },
    changed: (application) => {
      if (application !== undefined) void notices.changed(application);
      lockScreens.changed();
    },
  };
}
