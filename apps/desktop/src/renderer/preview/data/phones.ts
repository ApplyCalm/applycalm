// Maya's phones, and each state of Settings' Phones on made-up data.
import type { AwayTrouble, PhonesView } from "../../../shared/phones.ts";
import { at } from "./time.ts";

const ON: PhonesView = {
  access: { state: "on" },
  tailscale: true,
  away: null,
  phones: [
    {
      id: "1",
      name: "Maya's iPhone",
      lastSeenAt: at(11, 2).toISOString(),
      here: true,
      notices: "on",
      away: null,
      tailscale: "came",
    },
    {
      id: "2",
      name: "هاتف مايا القديم",
      lastSeenAt: at(8, 14).toISOString(),
      here: false,
      notices: null,
      away: null,
      tailscale: "notYet",
    },
  ],
  pairing: null,
};
/** Access that did not start has no phone connected. */
const AWAY = ON.phones.map((phone) => ({ ...phone, here: false, tailscale: null }));
const OFF: PhonesView = {
  access: { state: "off" },
  tailscale: false,
  away: null,
  phones: [],
  pairing: null,
};
/** The same phones while Tailscale is off at the computer. */
const NO_TAILSCALE = ON.phones.map((phone) => ({ ...phone, tailscale: null }));
/** A build that knows ApplyCalm's own server, where one phone has not been home since. */
const SERVED: PhonesView = {
  ...ON,
  tailscale: false,
  away: { choice: "on" },
  phones: NO_TAILSCALE.map((phone) => ({ ...phone, away: phone.here })),
};
const AWAY_SERVED = SERVED.phones.map((phone) => ({ ...phone, here: false }));
const troubled = (trouble: AwayTrouble): PhonesView => ({
  ...SERVED,
  away: { choice: "on", trouble },
});

const MADE_UP_CODE = JSON.stringify({
  applycalm: "phone",
  hosts: ["192.168.0.24"],
  port: 24_817,
  key: `${"Maya".repeat(10)}May`,
  code: `${"Maya".repeat(5)}Ma`,
});
const CODE = { state: "code", text: MADE_UP_CODE, until: at(11, 25).getTime() } as const;

/** By the address after "settings/phones/". */
const VIEWS: Readonly<Record<string, PhonesView>> = {
  none: { ...ON, tailscale: false, phones: [] },
  "no-address": { ...ON, tailscale: false, access: { state: "noAddress" }, phones: AWAY },
  "port-taken": { ...ON, access: { state: "portTaken" }, phones: AWAY },
  "port-taken-partly": { ...ON, access: { state: "on", taken: true } },
  off: { ...ON, access: { state: "off" }, phones: AWAY },
  "notices-failing": { ...ON, phones: AWAY.map((phone) => ({ ...phone, notices: "failing" })) },
  "off-not-saved": { ...ON, access: { state: "offNotSaved" }, phones: AWAY },
  "away-off": { ...SERVED, away: { choice: "off" }, phones: NO_TAILSCALE },
  "away-on": SERVED,
  "away-not-saved": { ...SERVED, away: { choice: "offNotSaved" }, phones: NO_TAILSCALE },
  "away-no-server": troubled("noServer"),
  "away-outdated": troubled("outdated"),
  "away-replaced": troubled("replaced"),
  "away-unread": { ...troubled("unread"), phones: NO_TAILSCALE },
  "away-no-address": { ...SERVED, access: { state: "noAddress" }, phones: AWAY_SERVED },
  "away-port-taken": { ...SERVED, access: { state: "portTaken" }, phones: AWAY_SERVED },
  "not-started": { ...ON, access: { state: "failed" }, phones: AWAY },
  code: { ...ON, pairing: CODE },
  ended: { ...ON, pairing: CODE },
  asking: { ...ON, pairing: { state: "asking", ask: 1, name: "Maya's tablet", digits: "407153" } },
  gone: { ...ON, pairing: { state: "gone" } },
};

export const phonesView = (state: string | undefined, first: boolean): PhonesView =>
  first ? OFF : ((state === undefined ? undefined : VIEWS[state]) ?? ON);
