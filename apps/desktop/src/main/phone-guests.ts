// The phones connected now: which of them the person knows, the one that asks to be let in, and
// the end of each. Only the desktop's own Settings allows, refuses or removes a phone.
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import { CODE_LASTS_MS, PairingCodes, sixDigits } from "@applycalm/core/phone-link/codes";
import { ComputerEnd } from "@applycalm/core/phone-link/link";
import type { Computer, FromPhone, NeedsYou, PairAsk } from "@applycalm/core/phone-link/messages";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { findPhone, pairPhone, removePhone, sawPhone } from "@applycalm/core/paired-devices";
import { Effect } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import { Beats } from "./phone-beat.ts";
import { cut, type Guest, isGone, leavesTab, newGuest, sameKey, tell } from "./phone-guest.ts";
import { cameLate, GuestCalls, type MakeCall } from "./phone-guest-calls.ts";
import type { PhoneLive } from "./phone-live.ts";
import type { PhoneMeeting } from "./phone-meeting.ts";
import { offServer } from "./phone-off-server.ts";
import { type NeedsOptions, PhoneNeeds } from "./phone-needs.ts";
import type { Caller as Visitor, CameTo, Visit } from "./phone-socket.ts";
import type { Pairing } from "./phone-pairing.ts";
import { shortened } from "./phone-tab.ts";
import { welcomeOf } from "./phone-welcome.ts";

export interface GuestsOptions extends Omit<NeedsOptions, "tabLocked"> {
  /** Where a phone finds this computer now, what it is called and what it carries out. */
  readonly place: () => Computer;
  readonly makeCall: MakeCall;
  /** Where the phones away from home meet this computer, in a build that knows the server. */
  readonly meeting: Pick<PhoneMeeting, "keyFor" | "kept"> | undefined;
  readonly live: PhoneLive;
  readonly changed: () => void;
  /** Hears where `phone` came to this computer, or of its port alone where a phone that came
   * through the server was told it. */
  readonly cameTo: (phone: number, at: Partial<CameTo> & Pick<CameTo, "port">) => Promise<void>;
  /** Takes back what a phone the person removed still waits for. */
  readonly removed: (phone: number) => Promise<void>;
  readonly failed: (error: unknown) => void;
}

/** What a phone says of anything but its own place on the list. */
type Said = Exclude<FromPhone, { readonly type: "unpair" }>;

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
  /** Whether the person's own setup keeps every phone off the live tab, as the phones know it. */
  #tabLocked = false;
  /** The phones removed since the start, and how often Phone access was turned off. */
  readonly #removed = new Set<number>();
  #turnedOff = 0;
  #closed = false;
  readonly #carries: GuestCalls;

  constructor(options: GuestsOptions) {
    this.#options = options;
    const { live, makeCall } = options;
    this.#carries = new GuestCalls(makeCall);
    this.#needs = new PhoneNeeds({ ...options, tabLocked: () => live.locked() === "ownSetup" });
  }

  get pairing(): Pairing | undefined {
    return this.#pairing;
  }

  isHere(phone: number): boolean {
    return this.#here.get(phone)?.gone === false;
  }

  /** Whether the person has the app open before them on a phone now. Its connection ends as the app
   * goes to the back, and a computer that stays connected says when nobody looks. */
  get anyHere(): boolean {
    return [...this.#here.values()].some(({ seat, gone }) => !gone && seat?.looking !== false);
  }

  /** What waits on the person, as a phone hears it, also while none is here (phone-lock-screens.ts). */
  needs(): Promise<NeedsYou> {
    return this.#looks.inTurn(() => this.#needs.look());
  }

  /** Tells, from now on, whether the person still allows `phone`. */
  still(phone: number): () => boolean {
    const turnedOff = this.#turnedOff;
    return () => this.#turnedOff === turnedOff && !this.#removed.has(phone);
  }

  /**
   * Meets a caller that knows nothing yet but this computer's address. One that came through
   * ApplyCalm's own server has to be the phone `must`, by its public key in base64url.
   */
  meet(own: KeyPair, { wire, ...caller }: Visitor, must?: string): Visit {
    // What the messages so far still wait for, such as a look in the store.
    let work = Promise.resolve();
    const step = (run: () => Promise<void>) => {
      const done = this.#steps.inTurn(async () => (guest.gone ? undefined : run()));
      // It keeps no answer, as a connection can last for days.
      work = Promise.all([work, done]).then(() => undefined);
    };
    const end: ComputerEnd = new ComputerEnd(nodeCrypto, own, wire, {
      opened: (theirKey) => {
        if (must === undefined || Buffer.from(theirKey).toString("base64url") === must)
          step(() => this.#opened(guest, theirKey));
        else cut(guest);
      },
      message: (message) => {
        if (message.type === "unpair") this.#unpair(guest);
        else step(() => this.#heard(guest, message));
      },
      ended: () => leavesTab(guest),
    });
    this.#calls += 1;
    const beats =
      must === undefined
        ? undefined
        : new Beats({
            say: (number) => this.#sayTo(guest, { type: "beat", number }),
            gone: () => cut(guest),
          });
    const guest: Guest = newGuest({ ...caller, call: this.#calls, end, beats });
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
    // It is not waited for, as a step of the line can ask here whether a phone is allowed.
    void this.#options.removed(phone).catch(this.#options.failed);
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

  /** Cuts off every phone that came through ApplyCalm's own server, as the person turned that off.
   * It waits for no answer of theirs. */
  readonly leavesServer = (): Promise<void> => offServer(this.#here.values());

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
    this.tabsChanged();
    const message = { type: "jobChanged", application: String(application) } as const;
    for (const guest of guests) this.#sayTo(guest, message);
    void this.#tellNeeds();
  }

  /** Tells every phone that something of the searches for jobs changed, with what waits. */
  looksChanged(): void {
    if (this.#welcomed().length > 0) void this.#tellNeeds();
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

  /** Looks at the live tab again, and tells each phone that heard of other tabs last. */
  tabsChanged(): void {
    const { live } = this.#options;
    live.look();
    const guests = this.#welcomed();
    for (const guest of guests) this.#tellTabs(guest);
    const locked = live.locked() === "ownSetup";
    if (locked === this.#tabLocked) return;
    this.#tabLocked = locked;
    if (guests.length > 0) void this.#tellNeeds();
  }

  #tellTabs(guest: Guest): void {
    const { tabs: all, ...rest } = this.#options.live.browserState();
    const tabs = { ...rest, tabs: all.map(shortened) };
    const text = JSON.stringify(tabs);
    // A phone that heard nothing yet knows of no tab.
    if (text === guest.tabs || (guest.tabs === undefined && tabs.tabs.length === 0)) return;
    guest.tabs = text;
    this.#sayTo(guest, tabs);
  }

  #sayTo(guest: Guest, message: Parameters<typeof tell>[1]): void {
    void tell(guest, message).catch(this.#options.failed);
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
    if (!isGone(guest)) guest.beats?.start();
    this.#needs.forget();
    this.#tabLocked = this.#options.live.locked() === "ownSetup";
    await this.#tellNeeds();
    this.#tellTabs(guest);
    await this.#options.workspace(sawPhone(id));
  }

  /** Tells an allowed phone where this computer is. Between two networks its connection is over,
   * but for one that came through the server. */
  async #welcome(guest: Guest): Promise<void> {
    const here = this.#options.place();
    if (guest.phone === undefined) return;
    if (here.hosts.length === 0 && guest.beats === undefined) return cut(guest);
    const welcome = await welcomeOf(this.#options, here, guest.phone);
    if (guest.gone) return;
    await guest.end.allow(welcome);
    guest.welcome = welcome;
    this.#sits(guest);
    const at = guest.at ?? (here.hosts.length > 0 ? { port: here.port } : undefined);
    // Only Settings shows it, so the phone does not wait for it and goes on without it.
    if (at !== undefined) void this.#options.cameTo(guest.phone, at).catch(this.#options.failed);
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

  /** Gives an allowed phone its seat at the live tab, for as long as this connection lasts. */
  #sits(guest: Guest): void {
    const { phone } = guest;
    if (phone === undefined || guest.gone || guest.seat !== undefined) return;
    const allowed = this.still(phone);
    guest.seat = this.#options.live.sit({
      tell: (message) => this.#sayTo(guest, message),
      still: () => !this.#closed && allowed(),
      failed: this.#options.failed,
    });
  }

  async #heard(guest: Guest, message: Said): Promise<void> {
    if (message.type === "beat") return guest.beats?.heard(message.number);
    if (message.type === "pair") return this.#asked(guest, message);
    const { phone, seat } = guest;
    // No phone the person has yet to allow may ask or do anything.
    if (phone === undefined || seat === undefined) return;
    if (message.type === "meetKept") {
      if (await this.#options.meeting?.kept(phone, message.key)) await tell(guest, message);
      return;
    }
    const late = cameLate(guest, message);
    if (late !== undefined) return late;
    if (message.type !== "call") return seat.hear(message);
    if (this.#closed) return tell(guest, { type: "answer", id: message.id, done: false });
    const allowed = { phone, seat, still: this.still(phone) };
    // It is not waited for, as Remove and the phone's own Stop must not wait behind it.
    void this.#carries.carryOut(guest, allowed, message).catch(this.#options.failed);
  }

  async #asked(guest: Guest, { code, name }: PairAsk): Promise<void> {
    // No phone is added through the server, and none that came that way is asked about.
    if (guest.beats !== undefined) return cut(guest);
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
    leavesTab(guest);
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
    if (asker !== undefined && asker !== guest && sameKey(asker, guest)) cut(guest);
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
