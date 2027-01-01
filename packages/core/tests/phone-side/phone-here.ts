// A phone and its computer for the tests: the real connection between them, with stand-ins for the
// phone's safe and its clock.
import assert from "node:assert/strict";
import type { FromPhone, NeedsYou } from "../../src/phone-link/messages.ts";
import type { Stays } from "../../src/phone-side/pace.ts";
import { PhoneLink } from "../../src/phone-side/phone-link.ts";
import {
  ANSWER_MS,
  type Dials,
  type Meets,
  QUIET_MS,
  SERVER_MS,
  SERVER_QUIET_MS,
} from "../../src/phone-side/ways.ts";
import { TestBox } from "./test-box.ts";
import { TestClock } from "./test-clock.ts";
import { type Guest, TestComputer, until } from "./test-computer.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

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

/** An app that stays connected for days, and the way it dials where that is not the system's own. */
export interface Stayer extends Stays {
  readonly dials?: Dials;
}

const digest = async (bytes: Uint8Array) => nodeCrypto.sha256(bytes);

export function phoneWith(box: TestBox, clock: TestClock, meets?: Meets, stayer?: Stayer) {
  const dials = stayer?.dials === undefined ? {} : { dials: stayer.dials };
  return new PhoneLink({ crypto: nodeCrypto, digest, clock, meets, stays: stayer, ...dials }, box);
}

/** Runs `body` with a phone and a computer. The phone's build knows the server where `meets` is given,
 * and it is an app that stays connected for days where `stays` is. */
export async function here(
  body: (at: Here) => Promise<void>,
  meets?: Meets,
  stays?: Stayer,
): Promise<void> {
  const computer = new TestComputer();
  await computer.open();
  const [box, clock] = [new TestBox(), new TestClock()];
  const link = phoneWith(box, clock, meets, stays);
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

export type Call = Extract<FromPhone, { readonly type: "call" }>;
export const callsOf = ({ heard }: Guest, name: Call["name"]): Call[] =>
  heard.flatMap((message) => (message.type === "call" && message.name === name ? [message] : []));

/** The call `name` that a connection hears as its `count`th. */
export const callTo = (guest: Guest, name: Call["name"], count = 1): Promise<Call> =>
  until(() => callsOf(guest, name)[count - 1]);

export const refuse = (guest: Guest, { id }: Call) =>
  guest.end.send({ type: "answer", id, done: false });
