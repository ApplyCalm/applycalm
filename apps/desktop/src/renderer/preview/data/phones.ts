// Maya's phones, and each state of Settings' Phones on made-up data.
import type { PhonesView } from "../../../shared/phones.ts";
import { at } from "./time.ts";

const ON: PhonesView = {
  access: { state: "on" },
  tailscale: true,
  phones: [
    {
      id: "1",
      name: "Maya's iPhone",
      lastSeenAt: at(11, 2).toISOString(),
      here: true,
      notices: "on",
    },
    {
      id: "2",
      name: "هاتف مايا القديم",
      lastSeenAt: at(8, 14).toISOString(),
      here: false,
      notices: null,
    },
  ],
  pairing: null,
};
/** Access that did not start has no phone connected. */
const AWAY = ON.phones.map((phone) => ({ ...phone, here: false }));
const OFF: PhonesView = { access: { state: "off" }, tailscale: false, phones: [], pairing: null };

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
  "not-started": { ...ON, access: { state: "failed" }, phones: AWAY },
  code: { ...ON, pairing: CODE },
  ended: { ...ON, pairing: CODE },
  asking: { ...ON, pairing: { state: "asking", ask: 1, name: "Maya's tablet", digits: "407153" } },
  gone: { ...ON, pairing: { state: "gone" } },
};

export const phonesView = (state: string | undefined, first: boolean): PhonesView =>
  first ? OFF : ((state === undefined ? undefined : VIEWS[state]) ?? ON);
