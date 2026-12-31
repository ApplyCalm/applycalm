// A phone away from home for the tests. A scripted phone and a stand-in of ApplyCalm's own server
// talk over real sockets (phone-desk.ts, meeting-place.ts). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mock } from "node:test";
import { type MeetingPlace, meetingPlace } from "../meeting-place.ts";
import { callsFrom, keeps, welcomed } from "../phone-at-server.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

export const VERSION = "1.2.3";

export interface At {
  readonly desk: Desk;
  readonly place: MeetingPlace;
}

/** Runs `body` with Phone access on and the way through the server on too. */
export async function atServer(body: (at: At) => Promise<void>): Promise<void> {
  const place = await meetingPlace();
  try {
    await withPhones(
      async (desk) => {
        await desk.access.throughServer(true);
        await body({ desk, place });
      },
      { address: place.address, version: VERSION },
    );
  } finally {
    await place.close();
  }
}

/** A phone that is paired and near, and its key for the server. */
export async function near(desk: Desk) {
  const { phone, invite } = await paired(desk, "Rana’s phone");
  // It heard the key as it was let in, which `paired` read past.
  await desk.access.throughServer(true);
  const { meet } = await welcomed(phone);
  return { phone, invite, own: phone.own, key: await keeps(phone, meet) };
}

/** A phone that left home, once the computer let it in through the server. */
export async function away({ desk, place }: At) {
  const home = await near(desk);
  await place.computer();
  home.phone.leave();
  await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
  const phone = callsFrom(place, home);
  assert.deepEqual(await phone.next(), { type: "opened" });
  const allowed = await welcomed(phone);
  return { ...home, phone, allowed };
}

export const isHere = async ({ access }: Desk) => (await access.view()).phones[0]?.here;
/** Lets `ms` pass for the counter and the wall alone, which a test holds. */
export const later = (ms: number) => mock.timers.tick(ms);
export const holdClock = () =>
  mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.now() });
