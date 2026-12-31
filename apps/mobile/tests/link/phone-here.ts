// A phone and its computer for the tests: the real connection between them, with stand-ins for the
// phone's safe and its clock.
import assert from "node:assert/strict";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { PhoneLink } from "../../src/link/phone-link.ts";
import {
  ANSWER_MS,
  type Meets,
  QUIET_MS,
  SERVER_MS,
  SERVER_QUIET_MS,
} from "../../src/link/ways.ts";
import { TestBox } from "./test-box.ts";
import { TestClock } from "./test-clock.ts";
import { type Guest, TestComputer, until } from "./test-computer.ts";
import { testCrypto, testDigest } from "./test-crypto.ts";

export const LIMIT = { timeout: 20_000 };
const CALL_WAITS = [ANSWER_MS, QUIET_MS, SERVER_MS, SERVER_QUIET_MS];
export const NAME = "Test phone";
export const ROW = {
  application: "7",
  company: "Harbour Lane Books",
  role: "Shop manager",
  kind: "question",
  key: "question 1",
} as const;
export const needs = (...waiting: NeedsYou["waiting"]): NeedsYou => ({ type: "needsYou", waiting });

export interface Here {
  readonly computer: TestComputer;
  readonly box: TestBox;
  readonly clock: TestClock;
  readonly link: PhoneLink;
}

export const phoneWith = (box: TestBox, clock: TestClock, meets?: Meets) =>
  new PhoneLink({ crypto: testCrypto, digest: testDigest, clock, meets }, box);

/** Runs `body` with a phone and a computer. The phone's build knows the server where `meets` is given. */
export async function here(body: (at: Here) => Promise<void>, meets?: Meets): Promise<void> {
  const computer = new TestComputer();
  await computer.open();
  const [box, clock] = [new TestBox(), new TestClock()];
  const link = phoneWith(box, clock, meets);
  try {
    await link.start();
    await body({ computer, box, clock, link });
    assert.deepEqual(computer.faults, []);
  } finally {
    link.back();
    link.stopPairing();
    computer.close();
  }
}

export const state = (link: PhoneLink, wanted: string) => until(() => link.view().state === wanted);
export const connection = (link: PhoneLink, wanted: string) =>
  until(() => {
    const view = link.view();
    return view.state === "paired" && view.connection === wanted;
  });
export const failure = (link: PhoneLink) =>
  until(() => {
    const view = link.view();
    return view.state === "pairingFailed" ? view.why : undefined;
  });
/** Ends the wait before the next call, and says how long it was. A call has waits of its own. */
export async function nextCall(clock: TestClock): Promise<number> {
  const { ms } = await until(() => clock.waiting.find((wait) => !CALL_WAITS.includes(wait.ms)));
  clock.pass();
  return ms;
}
/** The computer hears the code and lets the phone in, as when the person presses Allow. */
export async function allow({ computer }: Here, guest: Guest): Promise<void> {
  await until(() => guest.heard.length > 0);
  await guest.end.allow(computer.place);
}
/** A phone that is allowed and connected. */
export async function paired(at: Here): Promise<Guest> {
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest();
  await allow(at, guest);
  await connection(at.link, "open");
  return guest;
}
