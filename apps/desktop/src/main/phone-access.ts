// Phone access: whether this computer listens for the person's phones, where, and what Settings
// shows of it (docs/ARCHITECTURE.md §8). It is off until the person turns it on.
import { randomInt } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import { writeInvite } from "@applycalm/core/phone-link/invite";
import type { NeedsYou, Place } from "@applycalm/core/phone-link/messages";
import type { PhoneRenamed } from "@applycalm/core/phone-link/phone-name";
import {
  listPhones,
  type PairedPhone,
  renamePhone,
  stillPaired,
} from "@applycalm/core/paired-devices";
import type { PairingShown, Phone, PhoneNoticesGo, PhonesView } from "../shared/phones.ts";
import type { Settings } from "../shared/settings.ts";
import { type Asker, checkStill, Refused } from "./asker.ts";
import { computerName } from "./computer-name.ts";
import type { AtServer } from "./meeting-line.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { isTailscaleAddress } from "./phone-addresses.ts";
import { PhoneGuests, type GuestsOptions } from "./phone-guests.ts";
import { computerKey } from "./phone-key.ts";
import { type Opened, PhoneListener } from "./phone-listener.ts";
import { PhoneMeeting } from "./phone-meeting.ts";
import { PhoneTailscale } from "./phone-tailscale.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import type { Workspace } from "./workspace.ts";

/** How often the addresses are read again, as the computer can join another network, and how often
 * a phone hears that the computer is still there. */
export const LOOK_MS = 10_000;
/** Below the ports systems give out by themselves, so another program rarely takes one. */
const [FIRST_PORT, LAST_PORT] = [20_000, 32_000];
const PORTS_TRIED = 20;

export interface PhoneAccessOptions extends Pick<
  GuestsOptions,
  "makeCall" | "live" | "waits" | "line" | "removed" | "newJobs" | "cvImport"
> {
  /** The app's data folder, which holds this computer's key. */
  readonly data: string;
  /** The system's own name for this computer. */
  readonly host: string;
  readonly workspace: Workspace;
  readonly settings: Pick<SettingsKeeper, "current" | "edit">;
  readonly addresses: () => readonly string[];
  /** The calls this computer carries out for a phone (phone-calls.ts). */
  readonly calls: readonly string[];
  /** How notifications reach each phone whose app is closed, by its id (phone-notices.ts). */
  readonly notices: () => Promise<ReadonlyMap<number, PhoneNoticesGo>>;
  /** ApplyCalm's own server, in a build that knows it. */
  readonly server: AtServer | undefined;
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

type Listening = PhonesView["access"];
const OFF: Listening = { state: "off" };

export class PhoneAccess {
  readonly #options: PhoneAccessOptions;
  readonly #guests: PhoneGuests;
  /** Where the phones away from home meet this computer (phone-meeting.ts). */
  readonly #meeting: PhoneMeeting | undefined;
  /** What is known of each phone's way over Tailscale. */
  readonly #tailscale: PhoneTailscale;
  #listener: PhoneListener;
  readonly #turns = oneAtATime();
  #key: KeyPair | undefined;
  #listening: Listening = OFF;
  #looking: NodeJS.Timeout | undefined;
  /** The addresses that the last look took up. */
  #taken: readonly string[] = [];
  /** Whether the person turned the way through the server off since the app began. It holds until
   * they turn it on again, also where the settings could not keep it. */
  #leftServer = false;

  constructor(options: PhoneAccessOptions) {
    this.#options = options;
    const { server, removed } = options;
    this.#tailscale = new PhoneTailscale(options);
    this.#meeting =
      server === undefined
        ? undefined
        : new PhoneMeeting({
            ...options,
            server,
            wanted: () => this.#atServer,
            meet: (caller, publicKey) => this.#guests.meet(this.#ownKey(), caller, publicKey),
          });
    this.#guests = new PhoneGuests({
      ...options,
      meeting: this.#meeting,
      cameTo: (phone, at) => this.#tailscale.came(phone, at),
      removed: async (phone) => {
        await Promise.all([removed(phone), this.#meeting?.sweep(), this.#tailscale.sweep()]);
      },
      place: () => ({
        ...this.#listener.place,
        ...computerName(options.host),
        calls: options.calls,
      }),
    });
    this.#listener = this.#newListener();
  }

  /** Whether Phone access is on, also while no network lets a phone in. */
  get on(): boolean {
    return this.#looking !== undefined;
  }

  /** Whether the person turned it off, also where the settings could not keep that. */
  get turnedOff(): boolean {
    return this.#saved()?.on !== true || this.#listening.state === "offNotSaved";
  }

  /** Whether a phone has its app open now. */
  get anyHere(): boolean {
    return this.#guests.anyHere;
  }

  /** Whether `phone` has its app open now. */
  isHere(phone: number): boolean {
    return this.#guests.isHere(phone);
  }

  /** What waits on the person and what works, as a connected phone hears it. */
  needs(): Promise<NeedsYou> {
    return this.#guests.needs();
  }

  /** Listens again as the app starts, when the person had Phone access on. */
  async start(): Promise<void> {
    const on = this.#saved()?.on === true;
    if (on) await this.#turns.inTurn(() => this.#begin());
    // A workspace restored from a copy knows none of the phones from before.
    await this.#tailscale.sweep();
    // With Phone access off nothing else reads which phones the server knows, as Settings says it.
    if (!on && this.#atServer) await this.#meeting?.sweep();
  }

  turn(on: boolean): Promise<void> {
    return this.#turns.inTurn(async () => {
      // An Off that could not be saved leaves the two apart, and On has to work after it.
      if (on === (this.#saved()?.on ?? false) && on === (this.#looking !== undefined)) return;
      try {
        await (on ? this.#turnOn() : this.#turnOff());
      } finally {
        this.#options.changed();
      }
    });
  }

  async #turnOn(): Promise<void> {
    // After an Off that could not be saved, the file says On already.
    if (this.#saved()?.on !== true) await this.#save({ ...this.#saved(), on: true });
    await this.#begin();
  }

  async #turnOff(): Promise<void> {
    try {
      await this.#stopListening("turnedOff");
    } finally {
      await this.#saveOff();
    }
  }

  /** The settings of an Off that failed still say On, and the next start listens again. */
  async #saveOff(): Promise<void> {
    try {
      await this.#save({ ...this.#saved(), on: false });
    } catch (error) {
      this.#listening = { state: "offNotSaved" };
      throw error;
    }
  }

  get #atServer(): boolean {
    return !this.#leftServer && this.#saved()?.throughServer === true;
  }

  /**
   * Lets the phones reach this computer through ApplyCalm's own server from now on, or not any more.
   * The ones connected now hear of it at once, and the others on their next connection.
   */
  throughServer(on: boolean): Promise<void> {
    return this.#turns.inTurn(async () => {
      try {
        await (on ? this.#useServer() : this.#leaveServer());
      } finally {
        this.#options.changed();
      }
    });
  }

  async #useServer(): Promise<void> {
    // The keys of an Off that could not delete them must not come back with this.
    if (!this.#atServer) await this.#meeting?.forget();
    this.#leftServer = false;
    if (!this.#atServer) await this.#save({ on: false, ...this.#saved(), throughServer: true });
    await this.#meets();
    await this.#guests.moved();
  }

  async #leaveServer(): Promise<void> {
    this.#leftServer = true;
    await this.#guests.leavesServer();
    const { throughServer: _, ...phones } = this.#saved() ?? { on: false };
    try {
      await this.#meeting?.forget();
    } finally {
      try {
        await this.#save(phones);
      } finally {
        await this.#guests.moved();
      }
    }
  }

  /** Waits for the phones at the server when the person has both on, and answers whether that began
   * now. */
  async #meets(): Promise<boolean> {
    if (this.#looking === undefined || this.#key === undefined || !this.#atServer) return false;
    return (await this.#meeting?.start()) ?? false;
  }

  /**
   * Leaves a port another program holds. The phones have to read a new code to find this one, so
   * the old port stays until the new one is open and saved.
   */
  otherPort(): Promise<void> {
    return this.#turns.inTurn(async () => {
      const listening = this.#listening;
      if (listening.state !== "portTaken" && !("taken" in listening)) return;
      const before = this.#saved()?.port;
      const next = this.#newListener();
      try {
        const opened = await this.#firstPort(next, this.#options.addresses());
        // The network went meanwhile, which the next look sees.
        if (opened.state !== "on") return;
        this.#listening = opened;
      } catch (error) {
        next.close();
        throw error;
      }
      this.#listener.close();
      this.#listener = next;
      // That cut off a phone that was being let in, which takes it off the list again. So none that
      // knows the old port comes after this note. Without it the new port is as good.
      if (before !== undefined) await this.#tailscale.left(before).catch(this.#options.failed);
      this.#options.changed();
      // One that is here through the server hears the new port, and need not be added again.
      await this.#guests.moved();
    });
  }

  /** Shows a code for a phone to read. It works while this computer can be reached. */
  showCode(): Promise<void> {
    return this.#turns.inTurn(async () => {
      if (this.#listening.state === "on") await this.#guests.showCode();
    });
  }

  /** In turn with the code it puts away, which can still be on its way. */
  stopPairing(): Promise<void> {
    return this.#turns.inTurn(() => this.#guests.stopPairing());
  }

  answer(ask: number, allow: boolean): Promise<void> {
    return this.#guests.answer(ask, allow);
  }

  remove(phone: number): Promise<void> {
    return this.#guests.remove(phone);
  }

  /** Keeps what the phone that asks calls itself. It names no other phone, and the page none. */
  async rename({ name }: typeof PhoneRenamed.Type, asker: Asker): Promise<void> {
    checkStill(asker);
    if (asker.phone === undefined) throw new Refused("Only a phone changes its own name.");
    await this.#options.workspace(renamePhone(asker.phone, name));
    this.#options.changed();
  }

  /** Notes where the phone that asks keeps this computer, which it does once its safe has it. */
  async confirmPlace(place: Place, asker: Asker): Promise<void> {
    checkStill(asker);
    if (asker.phone === undefined) throw new Refused("Only a phone says what it keeps.");
    await this.#tailscale.keeps(asker.phone, place);
  }

  /**
   * What tells from now on whether the person still allows `phone`, or nothing once they do not.
   * After a restart the store alone decides, as an Off and On before it left no trace there.
   */
  async allowed(phone: number): Promise<(() => boolean) | undefined> {
    const still = this.#guests.still(phone);
    const on = () => this.#saved()?.on === true && this.#looking !== undefined;
    const paired = on() && (await this.#options.workspace(stillPaired(phone)));
    return paired && on() && still() ? still : undefined;
  }

  /** Tells the phones connected now that `application` changed. */
  jobChanged(application: number): void {
    this.#guests.jobChanged(application);
  }

  /** Tells the phones connected now that a search for jobs or the import of a CV changed. */
  listChanged(): void {
    this.#guests.listChanged();
  }

  /** The tabs, whose they are or the settings changed. */
  tabsChanged(): void {
    this.#guests.tabsChanged();
  }

  async view(): Promise<PhonesView> {
    const phones = await this.#options.workspace(listPhones);
    const notices = await this.#options.notices();
    const addresses = this.#options.addresses();
    this.#lookAt(addresses);
    const shown = phones.map((phone) => this.#shownOf(phone, notices, addresses));
    return {
      access: this.#listening,
      tailscale: addresses.some(isTailscaleAddress),
      away: this.#away(),
      phones: (await Promise.all(shown)).filter((phone) => phone !== undefined),
      pairing: this.#pairingShown(),
    };
  }

  /** The row of `phone`, or undefined where the person removed it meanwhile. */
  async #shownOf(
    phone: PairedPhone,
    notices: ReadonlyMap<number, PhoneNoticesGo>,
    hosts: readonly string[],
  ): Promise<Phone | undefined> {
    const here = { hosts, port: this.#saved()?.port };
    const [tailscale, known] = await Promise.all([
      this.#tailscale.of(phone.id, here),
      this.#meeting === undefined ? false : this.#meeting.knows(phone.id),
    ]);
    if (tailscale === undefined || known === undefined) return undefined;
    // It hears this computer's new port through the server once Phone access is on, and needs no
    // new code.
    const served = known && this.#atServer;
    return {
      ...phone,
      id: String(phone.id),
      here: this.#guests.isHere(phone.id),
      notices: notices.get(phone.id) ?? null,
      away: this.#meeting?.waits === true ? known : null,
      tailscale: tailscale === "addAgain" && served ? "notYet" : tailscale,
    };
  }

  /** Takes up `addresses` at once when they are new, as a phone that connects before the next look
   * would hear of none of them. The page hears of what came of it. */
  #lookAt(addresses: readonly string[]): void {
    if (this.#looking === undefined || isDeepStrictEqual(addresses, this.#taken)) return;
    this.#taken = addresses;
    void this.#turns.inTurn(() => this.#look()).catch(this.#options.failed);
  }

  #away(): PhonesView["away"] {
    if (this.#meeting === undefined) return null;
    if (this.#saved()?.throughServer !== true) return { choice: "off" };
    if (this.#leftServer) return { choice: "offNotSaved" };
    const { trouble } = this.#meeting;
    return trouble === undefined ? { choice: "on" } : { choice: "on", trouble };
  }

  quit(): Promise<void> {
    // At once, and not in turn, as the quit already looks for the work it has to wait for.
    this.#guests.close();
    return this.#turns.inTurn(() => this.#stopListening("quit"));
  }

  #newListener(): PhoneListener {
    return new PhoneListener({
      failed: this.#options.failed,
      meet: (caller) => this.#guests.meet(this.#ownKey(), caller),
    });
  }

  #saved(): Settings["phones"] {
    return this.#options.settings.current().phones;
  }

  async #save(phones: NonNullable<Settings["phones"]>): Promise<void> {
    await this.#options.settings.edit((current) => ({ ...current, phones }));
  }

  async #begin(): Promise<void> {
    this.#looking = setInterval(() => {
      this.#guests.sayAgain();
      this.#listener.asksPhones();
      this.#meeting?.look();
      void this.#turns.inTurn(() => this.#look()).catch(this.#options.failed);
    }, LOOK_MS);
    await this.#look();
  }

  async #stopListening(as: Parameters<PhoneGuests["sendAway"]>[0]): Promise<void> {
    clearInterval(this.#looking);
    this.#looking = undefined;
    this.#meeting?.stop();
    try {
      await this.#guests.sendAway(as);
    } finally {
      this.#listener.close();
      this.#listening = OFF;
    }
  }

  /** Listens on the addresses this computer has now, and tries again where it could not. */
  async #look(): Promise<void> {
    if (this.#looking === undefined) return;
    const { state } = this.#listening;
    const [before, place] = [this.#shown(), JSON.stringify(this.#listener.place)];
    try {
      this.#key ??= await computerKey(this.#options.data);
      this.#taken = this.#options.addresses();
      this.#listening = await this.#listen(this.#taken);
    } catch (error) {
      this.#listener.close();
      this.#listening = { state: "failed" };
      // Settings shows the state for as long as it lasts, and the log holds the error once.
      if (state !== "failed") this.#options.failed(error);
    }
    // No phone can call with the code, and it must not come back with another network.
    if (this.#listening.state !== "on") await this.#guests.stopPairing();
    // A connected phone calls the new address next time, and need not pair again.
    if (JSON.stringify(this.#listener.place) !== place) {
      await this.#guests.moved();
      this.#meeting?.hurry();
    }
    // A phone that was quicker than this heard of no key.
    if (await this.#meets()) await this.#guests.moved();
    if (this.#shown() !== before) this.#options.changed();
  }

  /** What the page would show, its code's text included, to tell whether a look changed it. */
  #shown(): string {
    return JSON.stringify([this.#listening, this.#listener.place]);
  }

  async #listen(addresses: readonly string[]): Promise<Listening> {
    if (addresses.length === 0) {
      this.#listener.close();
      return { state: "noAddress" };
    }
    const kept = this.#saved()?.port;
    if (kept === undefined) return this.#firstPort(this.#listener, addresses);
    const opened = await this.#listener.listen(addresses, kept);
    return listeningOf(opened);
  }

  /** Finds a port no program uses on any of the addresses, and keeps it. */
  async #firstPort(listener: PhoneListener, addresses: readonly string[]): Promise<Listening> {
    for (let tried = 0; tried < PORTS_TRIED; tried += 1) {
      const port = randomInt(FIRST_PORT, LAST_PORT);
      const opened = await listener.listen(addresses, port);
      if (opened.taken.length > 0) continue;
      if (opened.hosts.length > 0) await this.#save({ ...this.#saved(), on: true, port });
      return listeningOf(opened);
    }
    throw new Error("Every port tried for phones is taken.");
  }

  #ownKey(): KeyPair {
    if (this.#key === undefined) throw new Error("This computer's key is not read yet.");
    return this.#key;
  }

  #pairingShown(): PairingShown | null {
    const { pairing } = this.#guests;
    const { place } = this.#listener;
    // No phone can ask now, and no new code can be shown. Between two networks it is nowhere yet.
    if (pairing === undefined || this.#listening.state !== "on" || place.hosts.length === 0)
      return null;
    if (pairing.state !== "code") return pairing;
    const { code, until } = pairing;
    // Another network can come while the code is on show, so its text is written each time.
    const invite = { ...place, key: this.#ownKey().publicKey, code };
    return { state: "code", text: writeInvite(invite), until };
  }
}

function listeningOf({ hosts, taken }: Opened): Listening {
  if (hosts.length > 0) return taken.length > 0 ? { state: "on", taken: true } : { state: "on" };
  return { state: taken.length > 0 ? "portTaken" : "noAddress" };
}
