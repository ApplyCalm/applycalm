// The phone's side of its one computer: pairing with it, staying connected while the app is in
// front, and what the screens show of that.
import type { Invite } from "../phone-link/invite.ts";
import type { FromWatcher } from "../phone-link/live-tab.ts";
import {
  type CallName,
  type Computer,
  FIRST_CALLS,
  type FromComputer,
} from "../phone-link/messages.ts";
import type { Schema } from "effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Hex from "effect/encoding/Hex";
import { type CallOver, ComputerCall, saysKept } from "./call.ts";
import { type CallEnd, Calls } from "./calls.ts";
import { type Kept, KeptComputer, type SafeBox } from "./kept.ts";
import { keptAfter, keptRefused, keptWaiting, sameKept } from "./kept-after.ts";
import {
  type LinkView,
  type Paired,
  pairedAfter,
  type PairedChange,
  type PairingFailure,
} from "./link-view.ts";
import type { Asking, PhoneTools } from "./link-tools.ts";
import { AGAIN_MS, Pace } from "./pace.ts";
import { WayBack } from "./way-back.ts";
import { lastFirst } from "./ways.ts";

export type { Connection, LinkView, PairingFailure } from "./link-view.ts";

export class PhoneLink {
  readonly #tools: PhoneTools;
  readonly #keep: KeptComputer;
  readonly #calls: Calls;
  readonly #listeners = new Set<() => void>();
  readonly #hearers = new Set<(message: FromComputer) => void>();
  #view: LinkView = { state: "starting" };
  #asking: Asking | undefined;
  #kept: Kept | undefined;
  /** The computer that just allowed the phone, until the safe holds it. No screen shows it yet. */
  #saving: Kept | undefined;
  #paired: Paired | undefined;
  #call: ComputerCall | undefined;
  /** The address that answered last, which is called first. */
  #host: string | undefined;
  /** Whether the phone last had the computer through the server. */
  #there = false;
  /** Whether the server said that this app is too old for it. The app goes on without it then. */
  #tooOld = false;
  /** The calls the computer carries out, as it said last. */
  #carriesOut: readonly string[] = FIRST_CALLS;
  #phoneName: string | undefined;
  /** The computer's time as it said it last, less the phone's steady count then. */
  #ahead: number | undefined;
  #inFront = true;
  readonly #pace: Pace;
  readonly #wayBack: WayBack;
  /** The tab that the person watches on this connection, and may hold. */
  #watches: number | undefined;
  /** Where the computer said last that it is. */
  #place = "";
  /** Whether the computer said what waits on this connection. */
  #listed = false;
  #stopWaiting: () => void = () => undefined;

  constructor(tools: PhoneTools, box: SafeBox) {
    this.#tools = tools;
    this.#keep = new KeptComputer(box);
    this.#calls = new Calls(tools.clock);
    this.#pace = new Pace(tools.clock, tools.stays);
    this.#wayBack = new WayBack({
      tools,
      everyMs: tools.stays?.lookMs,
      wanted: () => this.#wantsNear(),
      takes: (call, host) => this.#changesTo(call, host),
      events: { heard: (message) => this.#heard(message), over: (why) => this.#lost(why) },
    });
  }

  readonly view = (): LinkView => this.#view;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** `hears` gets everything the computer says, for as long as the phone has it. */
  readonly onMessage = (hears: (message: FromComputer) => void): (() => void) => {
    this.#hearers.add(hears);
    return () => this.#hearers.delete(hears);
  };

  /** Whether the phone hears the computer, and the computer the phone. */
  readonly isOpen = (): boolean =>
    this.#view.state === "paired" && this.#view.connection === "open";

  /** The computer of this phone, by its public key. */
  readonly computer = (): string | undefined =>
    this.#view.state === "paired" && this.#kept !== undefined
      ? Base64Url.encode(this.#kept.key)
      : undefined;

  /** Says something of the tab the phone watches. Without a connection it goes nowhere. */
  readonly tell = (message: FromWatcher): void => {
    if (message.type === "unwatch") this.#watches = undefined;
    if (message.type === "watch" && this.isOpen()) this.#watches = message.tab;
    // It fails only when the call is over, and then `over` says so.
    if (this.isOpen()) void Promise.allSettled([this.#call?.send(message)]);
  };

  /** Whether the computer carries `name` out. One from before the call does not. */
  readonly carries = (name: CallName): boolean => this.#carriesOut.includes(name);

  /** Ends once an ask would leave at once, or undefined where it does. */
  readonly ready = (): Promise<void> | undefined => this.#wayBack.settled();

  /** Asks the computer for one thing, once. A connection that is not open leaves it not known. */
  readonly ask = async (name: CallName, input?: Schema.Json): Promise<CallEnd> => {
    const ready = this.ready();
    if (ready !== undefined) await ready;
    const call = this.#call;
    if (call === undefined || this.#paired?.connection !== "open") return { state: "unknown" };
    if (!this.carries(name)) return { state: "updateComputer" };
    return this.#calls.make(async (message) => call.send(message), name, input);
  };

  /** Asks the computer to call this phone `name`, and shows the name once it does. */
  readonly rename = async (name: string): Promise<CallEnd> => {
    const end = await this.ask("renamePhone", { name });
    if (end.state === "done" && this.#paired !== undefined) {
      this.#phoneName = name;
      this.#showPaired({});
    }
    return end;
  };

  /** The computer's time now, whatever the phone's own clock says. Undefined if it named none. */
  readonly computerNow = (): number | undefined =>
    this.#ahead === undefined ? undefined : this.#ahead + this.#tools.clock.steady();

  /** What the computer names a file of `bytes` by, SHA-256 in hex. */
  readonly digest = async (bytes: Uint8Array): Promise<string> =>
    Hex.encode(await this.#tools.digest(bytes));

  /** An answer is of a kind this app does not know, so it is as old as for a message it cannot read. */
  readonly outdated = (): void => {
    if (!this.isOpen()) return;
    this.#hangUp();
    this.#lost("updatePhone");
  };

  /** Reads the computer the phone kept, and calls it. */
  async start(): Promise<void> {
    this.#show({ state: "starting" });
    try {
      this.#kept = await this.#keep.read();
    } catch {
      // The screen says so and offers to try again or start over.
      this.#show({ state: "unreadable" });
      return;
    }
    if (this.#kept === undefined) this.#show({ state: "alone", removed: false });
    else this.#callComputer("calling");
  }

  /** Asks the computer of `invite` to allow this phone, with a key made for it. */
  pair(invite: Invite, name: string): void {
    this.#show({ state: "pairing", digits: undefined });
    this.#ask({ invite, name, own: this.#tools.crypto.newKeyPair(), again: 0 });
  }

  stopPairing(): void {
    const { state } = this.#view;
    if (state !== "pairing" && state !== "pairingFailed") return;
    const saving = this.#saving !== undefined;
    // The person may have pressed Allow by now, also when the phone has not heard of it.
    void this.#call?.unpair();
    this.#call = undefined;
    this.#leave(false);
    if (saving) void this.#forgetLeft();
  }

  /** When the safe has done all it was asked until now, which an app waits for as it closes. */
  readonly settled = (): Promise<void> => this.#keep.settled();

  /** Should the safe refuse, it holds a computer that allowed this phone. The phone then shows it,
   * and the person can forget it there. */
  async #forgetLeft(): Promise<void> {
    const [{ status }] = await Promise.allSettled([this.#keep.forget()]);
    if (status === "rejected" && this.#view.state === "alone") await this.start();
  }

  /** The app came to the front, or the person asks to try again. */
  front(): void {
    this.#inFront = true;
    const view = this.#view;
    // The code was not used, and the person may just have allowed the phone to use the network.
    if (view.state === "pairingFailed" && view.why === "unreachable" && this.#asking !== undefined)
      this.pair(this.#asking.invite, this.#asking.name);
    // The connection ended as the app was not in front.
    if (view.state === "pairing" && this.#call === undefined && this.#asking !== undefined)
      this.#ask({ ...this.#asking, again: 1 });
    if (view.state !== "paired") return;
    this.#pace.fresh();
    if (this.#call === undefined) this.#callComputer("calling");
    else if (view.connection === "away") this.#showPaired({ connection: "calling" });
    else this.#wayBack.look();
  }

  /** The app left the front. Pairing goes on, as the person may look at another app meanwhile. */
  back(): void {
    this.#inFront = false;
    if (this.#kept === undefined) return;
    this.#hangUp();
    this.#showPaired({ connection: "calling" });
    this.#keepsAgain();
  }

  /** Forgets the computer and the phone's key for it. It fails when the safe does, and then the
   * phone keeps its computer. */
  async forget(): Promise<void> {
    const kept = this.#kept;
    this.#kept = undefined;
    this.#hangUp();
    try {
      await this.#keep.forget();
    } catch (error) {
      // Two presses can be under way, and the second one found no computer.
      this.#kept ??= kept;
      this.#callComputer("calling");
      throw error;
    }
    this.#leave(false);
  }

  #show(view: LinkView): void {
    this.#view = view;
    for (const changed of this.#listeners) changed();
  }

  #showPaired(change: PairedChange): void {
    this.#paired = pairedAfter(this.#paired, change, {
      kept: this.#kept,
      host: this.#host,
      there: this.#there,
      tooOld: this.#tooOld,
      phone: this.#phoneName,
      listed: this.#listed,
    });
    if (this.#saving === undefined) this.#show(this.#paired);
  }

  #hangUp(): void {
    this.#stopWaiting();
    this.#wayBack.end();
    this.#call?.end();
    this.#call = undefined;
    this.#over();
  }

  /** What belonged to a connection ends with it. */
  #over(): void {
    this.#listed = false;
    this.#watches = undefined;
    this.#calls.lost();
  }

  #leave(removed: boolean): void {
    this.#hangUp();
    this.#asking = undefined;
    this.#kept = undefined;
    this.#saving = undefined;
    this.#paired = undefined;
    this.#host = undefined;
    this.#there = false;
    this.#ahead = undefined;
    this.#show({ state: "alone", removed });
  }

  #ask(asking: Asking): void {
    this.#hangUp();
    this.#asking = asking;
    const { invite, name, own } = asking;
    const call = new ComputerCall(
      this.#tools,
      { own, computer: invite },
      {
        opened: (host) => {
          this.#reached(host);
          // It fails only when the call is over, and then `over` says so.
          void call.send({ type: "pair", code: invite.code, name });
        },
        heard: (message) => this.#heardAnswer(message, asking),
        // The same call goes on once the computer allowed the phone.
        over: (why) => (this.#kept === undefined ? this.#askAgain(why, asking) : this.#lost(why)),
      },
    );
    this.#call = call;
    call.start();
  }

  /**
   * The person may have allowed the phone while it heard nothing, as an iPhone stops an app it does
   * not show. The computer knows the phone's key then, so the phone calls again with it.
   */
  #askAgain(why: CallOver, asking: Asking): void {
    const asked = this.#view.state === "pairing" && this.#view.digits !== undefined;
    const wait = AGAIN_MS[asking.again];
    if (!asked || wait === undefined || why === "updatePhone" || why === "updateComputer") {
      this.#pairingFailed(asked && wait === undefined ? "lost" : why);
      return;
    }
    this.#call = undefined;
    // `front` does it for an app that is not in front.
    if (!this.#inFront) return;
    this.#stopWaiting = this.#tools.clock.after(wait, () =>
      this.#ask({ ...asking, again: asking.again + 1 }),
    );
  }

  #pairingFailed(why: PairingFailure): void {
    this.#hangUp();
    this.#show({ state: "pairingFailed", why });
  }

  #heardAnswer(message: FromComputer, { own, invite, again }: Asking): void {
    if (this.#kept !== undefined) this.#heard(message);
    else if (message.type !== "pair") return;
    else if (message.state === "waiting") this.#show({ state: "pairing", digits: message.digits });
    else if (message.state === "refused") {
      const { digits } = this.#view.state === "pairing" ? this.#view : { digits: undefined };
      const asked = again > 0 ? "lost" : "refused";
      this.#pairingFailed(digits === undefined ? "codeRefused" : asked);
    } else {
      this.#told(message);
      const { hosts, port, key } = invite;
      const known = { ownKey: own.privateKey, key, hosts, port };
      const said = this.#usable(message);
      void this.#admitted(keptAfter(known, said, this.#host), saysKept(this, this.#call, said));
    }
  }

  /** `saved` runs once the safe holds the computer. */
  async #admitted(kept: Kept, saved: ReturnType<typeof saysKept>): Promise<void> {
    this.#kept = kept;
    this.#saving = kept;
    this.#asking = undefined;
    this.#connected();
    const written = await this.#keep.write(kept);
    // The person or the computer ended it meanwhile.
    if (this.#saving !== kept) return;
    this.#saving = undefined;
    if (written) saved(kept);
    if (!written) {
      // The phone would forget the computer once it closes, so pairing has failed.
      this.#kept = undefined;
      this.#paired = undefined;
      this.#pairingFailed("notSaved");
    } else if (this.#inFront && this.#call !== undefined) this.#showPaired({});
    else this.#callComputer("calling");
  }

  /** Calls the computer while the app is in front. `front` does it for an app that is not. */
  #callComputer(connection: "calling" | "away"): void {
    if (this.#kept === undefined) return;
    this.#hangUp();
    this.#showPaired({ connection });
    this.#keepsAgain();
    if (!this.#inFront) return;
    const { ownKey, ...computer } = this.#kept;
    const call = new ComputerCall(
      { ...this.#tools, meets: this.#tooOld ? undefined : this.#tools.meets },
      {
        own: this.#tools.crypto.keyPairOf(ownKey),
        computer: { ...lastFirst(computer, this.#host), wasThere: this.#there },
      },
      {
        opened: (host) => this.#reached(host),
        heard: (message) => this.#heard(message),
        tooOldForServer: () => {
          this.#tooOld = true;
        },
        serverIsFull: this.#pace.full,
        over: (why) => this.#lost(why),
      },
    );
    this.#call = call;
    call.start();
  }

  #reached(host: string | undefined): void {
    this.#there = host === undefined;
    // The one before stays, as the person can come home again.
    if (host !== undefined) this.#host = host;
  }

  /** What to look for at the computer's own addresses, while nothing keeps the app at the server. */
  #wantsNear() {
    const kept = this.#kept;
    const isBusy = this.#calls.waits || this.#watches !== undefined;
    if (kept === undefined || !this.#there || !this.isOpen() || isBusy) return undefined;
    const { ownKey, ...computer } = kept;
    return { own: this.#tools.crypto.keyPairOf(ownKey), computer };
  }

  /** Goes on with `call`, on which the computer answered at its own address `host`. It is a new
   * connection, and the computer says everything anew on it. */
  #changesTo(call: ComputerCall, host: string | undefined): void {
    this.#stopWaiting();
    this.#call?.end();
    this.#call = call;
    this.#over();
    this.#reached(host);
    this.#showPaired({ connection: "calling" });
  }

  #heard(message: FromComputer): void {
    if (message.type === "needsYou") {
      this.#listed = true;
      this.#showPaired({ said: message });
    }
    if (message.type === "answer") this.#calls.answered(message);
    if (message.type === "unwatched" && message.tab === this.#watches) this.#watches = undefined;
    if (message.type === "meetKept") void this.#keeps((kept) => keptWaiting(kept, message.key));
    if (message.type !== "pair") {
      for (const hears of this.#hearers) hears(message);
      return;
    }
    if (message.state === "allowed") {
      this.#told(message);
      const before = this.#place;
      this.#place = JSON.stringify([message.hosts, message.port]);
      void this.#moved(this.#usable(message));
      this.#connected();
      if (message.hosts.length > 0 && this.#place !== before) this.#wayBack.look();
    } else if (message.state === "refused") void this.#removed();
  }

  /** What the computer says on each connection, and the phone keeps only while the app runs. */
  #told({ calls, now, phone }: Computer): void {
    this.#carriesOut = calls ?? FIRST_CALLS;
    this.#phoneName = phone;
    this.#ahead = now === undefined ? undefined : now - this.#tools.clock.steady();
  }

  /** What this build can use of it. One that knows no server keeps no key for it, and must not tell
   * the computer that it does. */
  #usable(computer: Computer): Computer {
    return this.#tools.meets === undefined ? { ...computer, meet: null } : computer;
  }

  #connected(): void {
    this.#pace.opened();
    this.#showPaired({ connection: "open" });
    this.#wayBack.connected(this.#there);
  }

  /** Keeps the computer's address, name and key for the server where one of them is new. */
  async #moved(computer: Computer): Promise<void> {
    const saved = saysKept(this, this.#call, computer);
    const at = this.#there ? undefined : this.#host;
    saved(await this.#keeps((kept) => keptAfter(kept, computer, at)));
  }

  /** Keeps what `next` makes of the computer, and answers what the safe holds of it then. By that
   * time the phone can have heard of another place, which the safe may still refuse. */
  async #keeps(next: (kept: Kept) => Kept): Promise<Kept | undefined> {
    const before = this.#kept;
    if (before === undefined) return undefined;
    const after = next(before);
    if (!sameKept(before, after)) this.#kept = after;
    const held = await this.#keep.write(after);
    // The computer says it again on the next connection, and the safe is asked again then.
    // Meanwhile the phone may have been removed.
    if (!held && this.#kept === after) {
      this.#kept = keptRefused(before, after);
      this.#showPaired({});
    }
    return held ? after : undefined;
  }

  /** Hands the safe what it refused before, such as that a key is gone, as the app would call the
   * server with that one after a restart. It writes nothing where the safe holds it. */
  #keepsAgain(): void {
    if (this.#saving === undefined) void this.#keeps((kept) => kept);
  }

  async #removed(): Promise<void> {
    this.#leave(true);
    // A key that stays is worth nothing. The next start calls with it, is refused and comes here.
    await Promise.allSettled([this.#keep.forget()]);
  }

  #lost(why: CallOver): void {
    this.#call = undefined;
    this.#over();
    if (why === "updatePhone" || why === "updateComputer") {
      this.#wayBack.end();
      this.#showPaired({ connection: why });
      return;
    }
    const wasOpen = this.#paired?.connection === "open";
    if (!wasOpen) this.#there = false;
    this.#showPaired({ connection: wasOpen ? "calling" : "away" });
    if (!this.#inFront) return;
    this.#stopWaiting = this.#tools.clock.after(this.#pace.next(), () =>
      this.#callComputer(wasOpen ? "calling" : "away"),
    );
  }
}
