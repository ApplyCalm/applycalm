// The phone's place at ApplyCalm's own server, kept in a part of the phone's safe for that alone.
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { Option, Schema } from "effect";
import type { Standing } from "../lock-screen/lock-screen.ts";
import type { SafeBox } from "@applycalm/core/phone-side/kept";
import type { Missed, Server } from "./server.ts";
import type { PhoneState } from "@applycalm/server-contract/sent";

const { phone: Id, key: Key } = NoticesWay.fields;

const Registration = Schema.Struct({
  /** What the server calls the phone, and the phone's own key there. */
  id: Id,
  key: Key,
  /** The computer it is for, and the key the phone made for that. Each computer gets a registration
   * of its own, so the key of the one before is worth nothing. */
  computer: Schema.String,
  computerKey: Key,
});
export type Registration = typeof Registration.Type;

const Kept = Schema.Struct({
  now: Schema.optionalKey(Registration),
  /** The keys of those that are over. The server may still have them. */
  over: Schema.Array(Key),
  /** The computer that has the way to this phone, or may have it, as its answer can be lost. */
  handed: Schema.optionalKey(Schema.String),
  /** That computer reached the phone the last time. */
  reached: Schema.optionalKey(Schema.Literal(true)),
});
type Kept = typeof Kept.Type;

const Written = Schema.fromJsonString(Kept);
const decode = Schema.decodeUnknownOption(Written);
const encode = Schema.encodeSync(Written);
const NONE: Kept = { over: [] };

export interface PlaceParts {
  readonly box: SafeBox;
  /** Loaded with the first call. */
  readonly server: () => Promise<Server>;
  readonly newKey: () => Registration["computerKey"];
  readonly now: () => number;
  /** Whose phone it is. In a build for a test, an iPhone's address is of Apple's test service. */
  readonly kind: Pick<IPhone, "system" | "sandbox"> | Pick<AndroidPhone, "system">;
}

type IPhone = Extract<typeof PhoneState.Type, { system: "ios" }>;
type AndroidPhone = Extract<typeof PhoneState.Type, { system: "android" }>;

/** Where Apple or Google reaches the app, and the status on the lock screen while one stands there. */
export interface Places {
  readonly address: string;
  readonly lockScreen: Standing | undefined;
}

/** The name of the drawing that shows the status (lock-screen/AtWork.tsx). */
const CARD = "AtWork";

export class ServerPlace {
  readonly #parts: PlaceParts;
  /** Undefined until the phone read it. */
  #kept: Kept | undefined;
  /** What the server was told last, since the app started. */
  #told: string | undefined;

  constructor(parts: PlaceParts) {
    this.#parts = parts;
  }

  /** The computer it is registered for. */
  get computer(): string | undefined {
    return this.#kept?.now?.computer;
  }

  /** Whether the server may still have a registration that is over. */
  get ending(): boolean {
    return (this.#kept ?? NONE).over.length > 0;
  }

  get handed(): string | undefined {
    return this.#kept?.handed;
  }

  /** Whether the way that `handed` has worked the last time. */
  get reached(): boolean {
    return this.#kept?.reached ?? false;
  }

  async read(): Promise<void> {
    if (this.#kept !== undefined) return;
    // What the phone cannot read is lost, and it registers again. The server deletes the old place
    // once Apple or Google says that nothing reaches it any more.
    this.#kept = Option.getOrElse(decode(await this.#parts.box.read()), () => NONE);
  }

  /** Keeps that `computer` may have the way from now on, or that none has. */
  async hands(computer: string | undefined): Promise<void> {
    if (computer === this.handed) return;
    const { handed: _before, reached: _then, ...rest } = this.#kept ?? NONE;
    await this.#keep(computer === undefined ? rest : { ...rest, handed: computer });
  }

  /** Keeps whether the computer reached the phone. Where it did not, the server may have lost the
   * phone, so it is told of it again before the next try. */
  async went(reached: boolean): Promise<void> {
    if (!reached) this.#told = undefined;
    if (reached === this.reached) return;
    const { reached: _before, ...rest } = this.#kept ?? NONE;
    await this.#keep(reached ? { ...rest, reached } : rest);
  }

  /** The registration is over. Its key stays until the server deleted it. */
  async leaves(): Promise<void> {
    const { now, ...rest } = this.#kept ?? NONE;
    if (now !== undefined) await this.#keep({ ...rest, over: [...rest.over, now.key] });
  }

  /** Has the server delete all that is over, or says why it did not. */
  async forgets(): Promise<"forgotten" | Missed> {
    for (const key of this.#kept?.over ?? []) {
      const server = await this.#parts.server();
      const forgotten = await server.forget(key);
      if (forgotten !== "forgotten") return forgotten;
      const kept = this.#kept ?? NONE;
      await this.#keep({ ...kept, over: kept.over.filter((other) => other !== key) });
    }
    return "forgotten";
  }

  /** The registration for `computer`, whose phone is reached at `places`. */
  async stands(computer: string, places: Places): Promise<Registration | Missed> {
    const before = this.#kept?.now;
    if (before !== undefined) {
      const told = await this.#tells(before, places);
      if (told !== "unknown") return told === "told" ? before : told;
    }
    const { server, newKey } = this.#parts;
    const given = await (await server()).register();
    if (typeof given === "string") return given;
    const now = { ...given, computer, computerKey: newKey() };
    // The computer that has the way before this one still hears if it is over.
    const { reached: _before, ...rest } = this.#kept ?? NONE;
    await this.#keep({ ...rest, now });
    const told = await this.#tells(now, places);
    if (told === "told") return now;
    return told === "unknown" ? "serverAway" : told;
  }

  async #tells({ id, key, computerKey }: Registration, { address, lockScreen }: Places) {
    const { server, now, kind } = this.#parts;
    const says = [id, address, lockScreen?.token].join(" ");
    if (this.#told === says) return "told";
    const phone = { change: now(), notices: address, computers: [computerKey] };
    const stands = lockScreen
      ? { status: lockScreen.handed.status, card: CARD, token: lockScreen.token }
      : null;
    const state =
      kind.system === "ios" ? { ...phone, ...kind, lockScreen: stands } : { ...phone, ...kind };
    const told = await (await server()).tell(key, state);
    if (told === "told") this.#told = says;
    return told;
  }

  async #keep(kept: Kept): Promise<void> {
    const { box } = this.#parts;
    const nothing = kept.now === undefined && kept.handed === undefined && kept.over.length === 0;
    await (nothing ? box.remove() : box.write(encode(kept)));
    this.#kept = kept;
  }
}
