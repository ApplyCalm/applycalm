// The phones connected now: which of them the person knows, the one that asks to be let in, and
// the end of each. Only the desktop's own Settings allows, refuses or removes a phone.
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import { CODE_LASTS_MS, PairingCodes, sixDigits } from "@applycalm/core/phone-link/codes";
import { ComputerEnd } from "@applycalm/core/phone-link/link";
import type {
  Computer,
  FromPhone,
  PairAsk,
  PairingCode,
} from "@applycalm/core/phone-link/messages";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { findPhone, pairPhone, removePhone, sawPhone } from "@applycalm/core/paired-devices";
import { Effect, type Schema } from "effect";
import { type Asker, phoneAsker } from "./asker.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PhoneCall } from "./phone-calls.ts";
import type { Caller, Visit } from "./phone-listener.ts";
import { PhoneNeeds } from "./phone-needs.ts";
import type { Workspace } from "./workspace.ts";

interface Guest {
  /** Its place among all who called, so the newer of two connections is known. */
  readonly call: number;
  readonly end: ComputerEnd;
  readonly known: () => void;
  /** The key it holds, once the connection is open. */
  key: Uint8Array | undefined;
  /** Its number, once it is known as a phone the person allowed. */
  phone: number | undefined;
  /** Whether it heard that it is allowed, so it may hear the rest. */
  welcome: boolean;
  /** The "Needs you" list as it heard it last. */
  needs: string | undefined;
  gone: boolean;
}

/** More calls at once than a person makes. One over it is refused, and none waits in a line. */
const CALLS_AT_ONCE = 8;

interface Asking {
  readonly state: "asking";
  /** Names this question, so an answer never reaches a phone that asked after it. */
  readonly ask: number;
  readonly name: string;
  readonly digits: string;
}

/** How adding a phone stands: a code on show, a phone that asks, or one that left as it asked. */
export type Pairing =
  | { readonly state: "code"; readonly code: PairingCode; readonly until: number }
  | Asking
  | { readonly state: "gone" };

export interface GuestsOptions {
  readonly workspace: Workspace;
  /** Where a phone finds this computer now, and what the computer is called. */
  readonly place: () => Computer;
  /** Carries out a call of an allowed phone, or fails (phone-calls.ts). */
  readonly makeCall: (call: PhoneCall, asker: Asker) => Promise<Schema.Json | undefined>;
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

type Said = Parameters<ComputerEnd["send"]>[0];
type Call = Extract<FromPhone, { readonly type: "call" }>;

/** Ends a connection, and lets nothing it still asked for happen. */
function cut(guest: Guest): void {
  guest.gone = true;
  guest.end.end();
}

/** Asked again after a wait, in which the phone can have left. */
const isGone = ({ gone }: Guest): boolean => gone;

/** Sends `message`, unless the phone is gone. */
async function tell({ end, gone }: Guest, message: Said): Promise<void> {
  if (!gone) await end.send(message);
}

export class PhoneGuests {
  readonly #options: GuestsOptions;
  readonly #codes = new PairingCodes();
  readonly #here = new Map<number, Guest>();
  /** Every step that reads or changes who is allowed, so a phone removed is never let in after. */
  readonly #steps = oneAtATime();
  #pairing: Pairing | undefined;
  #asker: Guest | undefined;
  #asks = 0;
  #calls = 0;
  /** What waits on the person, read by one look at a time, and the look that has not begun yet. */
  readonly #needs: PhoneNeeds;
  readonly #looks = oneAtATime();
  #look: Promise<void> | undefined;
  /** The phones removed since the start, and how often Phone access was turned off. */
  readonly #removed = new Set<number>();
  #turnedOff = 0;
  #closed = false;
  /** How many calls of each phone are being carried out, also those of a connection it lost. */
  readonly #underWay = new Map<number, number>();

  constructor(options: GuestsOptions) {
    this.#options = options;
    this.#needs = new PhoneNeeds(options.workspace);
  }

  get pairing(): Pairing | undefined {
    return this.#pairing;
  }

  isHere(phone: number): boolean {
    return this.#here.has(phone);
  }

  /** Tells, from now on, whether the person still allows `phone`. */
  still(phone: number): () => boolean {
    const turnedOff = this.#turnedOff;
    return () => this.#turnedOff === turnedOff && !this.#removed.has(phone);
  }

  /** Meets a caller that knows nothing yet but this computer's address. */
  meet(own: KeyPair, { wire, known }: Caller): Visit {
    // What the messages so far still wait for, such as a look in the store.
    let work = Promise.resolve();
    const step = (run: () => Promise<void>) => {
      const done = this.#steps.inTurn(async () => (guest.gone ? undefined : run()));
      // It keeps no answer, as a connection can last for days.
      work = Promise.all([work, done]).then(() => undefined);
    };
    const end: ComputerEnd = new ComputerEnd(nodeCrypto, own, wire, {
      opened: (theirKey) => step(() => this.#opened(guest, theirKey)),
      message: (message) => {
        if (message.type === "unpair") this.#unpair(guest);
        else step(() => this.#heard(guest, message));
      },
      ended: () => {
        guest.gone = true;
      },
    });
    this.#calls += 1;
    const call = this.#calls;
    const guest: Guest = {
      call,
      end,
      known,
      key: undefined,
      phone: undefined,
      welcome: false,
      needs: undefined,
      gone: false,
    };
    return {
      receive: async (frame) => {
        await end.receive(frame);
        await work;
      },
      late: () => {
        void this.#steps.inTurn(() => this.#late(guest)).catch(this.#options.failed);
      },
      gone: () => {
        cut(guest);
        void this.#steps.inTurn(() => this.#went(guest)).catch(this.#options.failed);
      },
    };
  }

  /** Shows a new code. The one before it, and a phone that asked with it, are out. */
  showCode(): Promise<void> {
    return this.#steps.inTurn(async () => {
      await this.#turnAway();
      const code = await Effect.runPromise(this.#codes.issue);
      this.#pairing = { state: "code", code, until: Date.now() + CODE_LASTS_MS };
      this.#options.changed();
    });
  }

  /** The person closed the code or the question. */
  stopPairing(): Promise<void> {
    return this.#steps.inTurn(async () => {
      if (this.#pairing === undefined) return;
      await this.#turnAway();
      this.#options.changed();
    });
  }

  /** The person's answer to question `ask`. One that is over changes nothing. */
  answer(ask: number, allow: boolean): Promise<void> {
    return this.#steps.inTurn(async () => {
      const [asking, guest] = [this.#pairing, this.#asker];
      if (asking?.state !== "asking" || asking.ask !== ask || guest?.key === undefined) return;
      // The phone left first, and `#went`, which comes next, says so with a way to try again.
      if (allow && guest.gone) return;
      try {
        if (allow) {
          const phone = { name: asking.name, publicKey: guest.key };
          const id = await this.#options.workspace(pairPhone(phone));
          // It left as it was being saved, such as with Cancel, and `#went` says so.
          if (isGone(guest)) return await this.#options.workspace(removePhone(id));
          this.#forgetPairing();
          await this.#admit(guest, id);
        } else await this.#turnAway();
      } finally {
        this.#options.changed();
      }
    });
  }

  /** Removes a phone and cuts it off, in the middle of anything it does. */
  remove(phone: number): Promise<void> {
    return this.#steps.inTurn(() => this.#drop(phone));
  }

  async #drop(phone: number): Promise<void> {
    await this.#options.workspace(removePhone(phone));
    this.#removed.add(phone);
    const guest = this.#here.get(phone);
    this.#here.delete(phone);
    if (guest !== undefined) await this.#refuse(guest);
    this.#options.changed();
  }

  /**
   * Refuses every call from now on, as the app quits. The quit waits for the work it finds, and a
   * call that came after it had looked would be cut off half done.
   */
  close(): void {
    this.#closed = true;
  }

  /**
   * Ends every connection. The calls under way end too as Phone access is turned off. At a quit
   * they are kept, as the quit waits for them and for the page's own.
   */
  sendAway(as: "turnedOff" | "quit"): Promise<void> {
    return this.#steps.inTurn(async () => {
      if (as === "turnedOff") this.#turnedOff += 1;
      const here = [...this.#here];
      this.#here.clear();
      // Every phone is cut before anything is saved, which can fail.
      for (const [, guest] of here) cut(guest);
      await this.#turnAway();
      for (const [id] of here) await this.#options.workspace(sawPhone(id));
    });
  }

  /** Tells every phone where this computer is now, after its addresses changed. */
  moved(): Promise<void> {
    return this.#steps.inTurn(async () => {
      for (const guest of this.#welcomed()) await this.#welcome(guest);
    });
  }

  /** Tells every phone that `application` changed, and what waits on the person since. */
  jobChanged(application: number): void {
    this.#needs.changed(application);
    const guests = this.#welcomed();
    // Nobody hears of it now, and the next phone is told of everything as it comes.
    if (guests.length === 0) return;
    const message = { type: "jobChanged", application: String(application) } as const;
    for (const guest of guests) void tell(guest, message).catch(this.#options.failed);
    void this.#tellNeeds();
  }

  /**
   * Sends the "Needs you" list again, and the phone that asks its digits. A computer that sleeps
   * closes no connection, so a phone knows it by its silence.
   */
  sayAgain(): void {
    void this.#steps.inTurn(() => this.#sayDigits()).catch(this.#options.failed);
    const guests = this.#welcomed();
    if (guests.length === 0) return;
    for (const guest of guests) guest.needs = undefined;
    void this.#tellNeeds();
  }

  async #sayDigits(): Promise<void> {
    const [asking, asker] = [this.#pairing, this.#asker];
    if (asking?.state !== "asking" || asker === undefined || asker.gone) return;
    await asker.end.answerPairing({ type: "pair", state: "waiting", digits: asking.digits });
  }

  #welcomed(): Guest[] {
    return [...this.#here.values()].filter(({ welcome, gone }) => welcome && !gone);
  }

  /** Sends the "Needs you" list to each phone that heard another one last. */
  #tellNeeds(): Promise<void> {
    // A look that has not begun yet sees this change too.
    this.#look ??= this.#looks
      .inTurn(async () => {
        this.#look = undefined;
        const needs = await this.#needs.look();
        const text = JSON.stringify(needs);
        const others = this.#welcomed().filter((guest) => guest.needs !== text);
        for (const guest of others) guest.needs = text;
        await Promise.all(others.map((guest) => tell(guest, needs)));
      })
      .catch(this.#options.failed);
    return this.#look;
  }

  async #opened(guest: Guest, theirKey: Uint8Array): Promise<void> {
    guest.key = theirKey;
    await this.#recognize(guest, theirKey);
  }

  /** Lets the caller in when its key is of a phone the person allowed, and refuses a removed one. */
  async #recognize(guest: Guest, key: Uint8Array): Promise<void> {
    const phone = await this.#options.workspace(findPhone(key));
    if (guest.gone || phone === undefined) return;
    if (phone.removed) await this.#refuse(guest);
    else await this.#admit(guest, phone.id);
    this.#options.changed();
  }

  async #admit(guest: Guest, id: number): Promise<void> {
    if (guest.gone) return;
    // A phone that lost its network calls again before the old connection is seen to be dead.
    const before = this.#here.get(id);
    if (before !== undefined && !before.gone && before.call > guest.call) {
      cut(guest);
      return;
    }
    guest.known();
    guest.phone = id;
    this.#here.set(id, guest);
    if (before !== undefined) cut(before);
    await this.#welcome(guest);
    this.#needs.forget();
    await this.#tellNeeds();
    await this.#options.workspace(sawPhone(id));
  }

  /** Tells an allowed phone where this computer is. Between two networks its connection is over. */
  async #welcome(guest: Guest): Promise<void> {
    const place = this.#options.place();
    if (place.hosts.length === 0) cut(guest);
    else {
      await guest.end.allow(place);
      guest.welcome = true;
    }
  }

  /** The phone hangs up right after it asks for this, so its connection is not waited for. */
  #unpair(guest: Guest): void {
    cut(guest);
    const dropped = this.#steps.inTurn(async () => {
      const { phone } = guest;
      if (phone !== undefined && !this.#removed.has(phone)) await this.#drop(phone);
    });
    void dropped.catch(this.#options.failed);
  }

  async #heard(guest: Guest, message: FromPhone): Promise<void> {
    if (message.type === "pair") await this.#asked(guest, message);
    else if (message.type === "call" && guest.phone !== undefined)
      // It is not waited for, as Remove and the phone's own Stop must not wait behind it.
      void this.#carryOut(guest, guest.phone, message).catch(this.#options.failed);
  }

  /** Carries out a call for as long as the person allows `phone`, also once its network is gone. */
  async #carryOut(guest: Guest, phone: number, { id, ...call }: Call): Promise<void> {
    const still = this.still(phone);
    const refused = { type: "answer", id, done: false } as const;
    const underWay = this.#underWay.get(phone) ?? 0;
    if (this.#closed || underWay >= CALLS_AT_ONCE) return tell(guest, refused);
    this.#underWay.set(phone, underWay + 1);
    try {
      const value = await this.#options.makeCall(call, phoneAsker(still, phone));
      const answer = { type: "answer", id, done: true } as const;
      await tell(guest, value === undefined ? answer : { ...answer, value });
    } catch {
      // The phone shows that it failed, as the app's page does of a call of its own.
      await tell(guest, refused);
    } finally {
      this.#underWay.set(phone, (this.#underWay.get(phone) ?? 1) - 1);
    }
  }

  async #asked(guest: Guest, { code, name }: PairAsk): Promise<void> {
    const known = guest.phone !== undefined;
    await this.#lookAgain(guest);
    if (guest.gone) return;
    // A code the person put away is not on show, and works no more.
    const fits =
      this.#pairing?.state === "code" && (await Effect.runPromise(this.#codes.spend(code)));
    if (!fits) {
      // An allowed phone loses nothing by an old code.
      if (guest.phone === undefined) await this.#turnDown(guest);
      return;
    }
    // It left as its code was spent, and the code works for no other phone.
    if (guest.gone) this.#pairing = { state: "gone" };
    else if (guest.phone !== undefined) {
      this.#forgetPairing();
      // The look above can have let it in just now, and told it so.
      if (known) await this.#welcome(guest);
    } else {
      guest.known();
      this.#asks += 1;
      const digits = sixDigits();
      this.#asker = guest;
      this.#pairing = { state: "asking", ask: this.#asks, name, digits };
      await guest.end.answerPairing({ type: "pair", state: "waiting", digits });
    }
    this.#options.changed();
  }

  async #refuse(guest: Guest): Promise<void> {
    if (guest.gone) return;
    guest.gone = true;
    try {
      await guest.end.answerPairing({ type: "pair", state: "refused" });
    } finally {
      guest.end.end();
    }
  }

  /** The caller's time is up, unless it was let in or asks by now. */
  async #late(guest: Guest): Promise<void> {
    if (guest === this.#asker) return;
    if (guest.key === undefined) cut(guest);
    try {
      await this.#lookAgain(guest);
    } catch (error) {
      // Nothing else would end it, as its time is over. The page hears of its end in `#went`.
      cut(guest);
      throw error;
    }
    if (guest.phone === undefined) await this.#turnDown(guest);
  }

  /** The person can have allowed this phone since it called, on another connection of its own. */
  async #lookAgain(guest: Guest): Promise<void> {
    if (guest.key === undefined || guest.phone !== undefined || guest.gone) return;
    await this.#recognize(guest, guest.key);
  }

  /** Refuses the caller. While the person is asked about the same phone, it only ends. */
  async #turnDown(guest: Guest): Promise<void> {
    const asker = this.#asker;
    const same =
      asker?.key !== undefined &&
      guest.key !== undefined &&
      Buffer.compare(asker.key, guest.key) === 0;
    if (same && asker !== guest) cut(guest);
    else await this.#refuse(guest);
  }

  /** Refuses the phone that asks, if any, and takes the code away. */
  async #turnAway(): Promise<void> {
    const asker = this.#asker;
    this.#forgetPairing();
    if (asker !== undefined) await this.#refuse(asker);
  }

  #forgetPairing(): void {
    this.#pairing = undefined;
    this.#asker = undefined;
  }

  async #went(guest: Guest): Promise<void> {
    if (this.#asker === guest) {
      this.#asker = undefined;
      this.#pairing = { state: "gone" };
      this.#options.changed();
    }
    const id = guest.phone;
    if (id === undefined || this.#here.get(id) !== guest) return;
    this.#here.delete(id);
    try {
      await this.#options.workspace(sawPhone(id));
    } finally {
      this.#options.changed();
    }
  }
}
