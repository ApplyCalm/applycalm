// The notifications on phones whose app is closed, with the clock, the windows and the network of
// this app (phone-notices.ts). A build that was given no address of ApplyCalm's own server has none.
import { app, net, powerMonitor } from "electron";
import { PHONE_CHANNELS } from "../shared/phones.ts";
import { PhoneNotices, type PhoneNoticesOptions } from "./phone-notices.ts";
import { passerOn } from "./server-notices.ts";
import { serverOf } from "./test-run.ts";

// How long after their last key or click the person counts as gone from the computer.
const IDLE_SECONDS = 60;

interface TellsPhones extends Pick<
  PhoneNoticesOptions,
  "workspace" | "waits" | "text" | "failed" | "later"
> {
  /** Phone access, once it is served: whether it is on, and whether a phone has its app open. */
  readonly phones: () => { readonly on: () => boolean; readonly here: () => boolean } | undefined;
  /** Whether the person has the app's window in front. */
  readonly inFront: () => boolean;
  readonly send: (channel: string, about: null) => void;
  readonly gone: () => boolean;
}

// The app's own page goes the same way, through a proxy that the computer's system names.
const throughChromium = (input: string | URL | Request, init?: RequestInit) =>
  net.fetch(input instanceof URL ? input.href : input, init);

export function phoneNoticesIn(options: TellsPhones): PhoneNotices | undefined {
  const { phones, inFront, gone, send } = options;
  const address = serverOf(process.env, APPLYCALM_TEST_BUILD, APPLYCALM_SERVER);
  if (address === undefined) return undefined;
  return new PhoneNotices({
    ...options,
    data: app.getPath("userData"),
    passOn: passerOn({ address, version: app.getVersion(), fetch: throughChromium }),
    phonesOn: () => phones()?.on() ?? false,
    sees: () =>
      phones()?.here() === true ||
      (inFront() && powerMonitor.getSystemIdleState(IDLE_SECONDS) === "active"),
    after: (then, ms) => void setTimeout(() => gone() || then(), ms),
    changed: () => send(PHONE_CHANNELS.phonesChanged, null),
  });
}
