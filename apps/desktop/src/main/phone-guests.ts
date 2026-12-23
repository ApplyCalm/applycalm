// The phones connected now: which of them the person knows, the one that asks to be let in, and
// the end of each. Only the desktop's own Settings allows, refuses or removes a phone.
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import { CODE_LASTS_MS, PairingCodes, sixDigits } from "@applycalm/core/phone-link/codes";
import { ComputerEnd } from "@applycalm/core/phone-link/link";
import type { FromPhone, PairAsk, PairingCode, Place } from "@applycalm/core/phone-link/messages";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { findPhone, pairPhone, removePhone, sawPhone } from "@applycalm/core/paired-devices";
import { Effect } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Caller, Visit } from "./phone-listener.ts";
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
  gone: boolean;
}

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

interface GuestsOptions {
  readonly workspace: Workspace;
  /** Where a phone finds this computer now. */
  readonly place: () => Place;
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

/** Ends a connection, and lets nothing it still asked for happen. */
function cut(guest: Guest): void {
  guest.gone = true;
  guest.end.end();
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

  constructor(options: GuestsOptions) {
    this.#options = options;
  }

  get pairing(): Pairing | undefined {
    return this.#pairing;
  }

  isHere(phone: number): boolean {
    return this.#here.has(phone);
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
      message: (message) => step(() => this.#heard(guest, message)),
      ended: () => {
        guest.gone = true;
      },
    });
    this.#calls += 1;
    const call = this.#calls;
    const guest: Guest = { call, end, known, key: undefined, phone: undefined, gone: false };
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
    return this.#steps.inTurn(async () => {
      await this.#options.workspace(removePhone(phone));
      const guest = this.#here.get(phone);
      this.#here.delete(phone);
      if (guest !== undefined) await this.#refuse(guest);
      this.#options.changed();
    });
  }

  /** Ends every connection, as Phone access is turned off or the app quits. */
  sendAway(): Promise<void> {
    return this.#steps.inTurn(async () => {
      const here = [...this.#here];
      this.#here.clear();
      // Every phone is cut before anything is saved, which can fail.
      for (const [, guest] of here) cut(guest);
      await this.#turnAway();
      for (const [id] of here) await this.#options.workspace(sawPhone(id));
    });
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
    await this.#options.workspace(sawPhone(id));
  }

  /** Tells an allowed phone where this computer is. Between two networks its connection is over. */
  async #welcome(guest: Guest): Promise<void> {
    const place = this.#options.place();
    if (place.hosts.length === 0) cut(guest);
    else await guest.end.allow(place);
  }

  async #heard(guest: Guest, message: FromPhone): Promise<void> {
    if (message.type === "pair") await this.#asked(guest, message);
    // A phone can do nothing here yet, and hears so instead of waiting for an answer.
    else if (message.type === "call")
      await guest.end.send({ type: "answer", id: message.id, done: false });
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
