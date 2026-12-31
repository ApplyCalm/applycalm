// Carries out what the connected phones ask for (phone-guests.ts), for as long as the person allows
// each of them.
import type { FromPhone } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import { phoneAsker } from "./asker.ts";
import type { Caller, PhoneCall } from "./phone-calls.ts";
import { type Guest, tell } from "./phone-guest.ts";
import type { PhoneSeat } from "./phone-seat.ts";

/** More calls at once than a person makes. One over it is refused, and none waits in a line. */
const CALLS_AT_ONCE = 8;

/** Carries out a call of an allowed phone, or fails (phone-calls.ts). */
export type MakeCall = (call: PhoneCall, caller: Caller) => Promise<Schema.Json | undefined>;

type Call = Extract<FromPhone, { readonly type: "call" }>;
/** What a phone says once it is allowed, and may do something with. */
export type Asked = Exclude<FromPhone, { readonly type: "pair" | "unpair" | "beat" | "meetKept" }>;

interface AllowedPhone {
  readonly phone: number;
  readonly seat: PhoneSeat;
  /** Whether the person still allows it. */
  readonly still: () => boolean;
}

export class GuestCalls {
  readonly #make: MakeCall;
  /** How many calls of each phone are being carried out, also those of a connection it lost. */
  readonly #underWay = new Map<number, number>();

  constructor(make: MakeCall) {
    this.#make = make;
  }

  /** Carries out a call for as long as the person allows the phone, also once its network is gone. */
  async carryOut(
    guest: Guest,
    { phone, seat, still }: AllowedPhone,
    { id, ...call }: Call,
  ): Promise<void> {
    const refused = { type: "answer", id, done: false } as const;
    const underWay = this.#underWay.get(phone) ?? 0;
    if (underWay >= CALLS_AT_ONCE) return tell(guest, refused);
    this.#underWay.set(phone, underWay + 1);
    try {
      const asker = { ...phoneAsker(still, phone), parts: guest.parts };
      const value = await this.#make(call, { asker, seat });
      const answer = { type: "answer", id, done: true } as const;
      await tell(guest, value === undefined ? answer : { ...answer, value });
    } catch {
      // The phone shows that it failed, as the app's page does of a call of its own.
      await tell(guest, refused);
    } finally {
      this.#underWay.set(phone, (this.#underWay.get(phone) ?? 1) - 1);
    }
  }
}

/**
 * Refuses what came too late to do anything, such as a press that ApplyCalm's own server held back.
 * It answers whether that was so. What only asks for pictures goes on.
 */
export function cameLate(guest: Guest, message: Asked): Promise<void> | undefined {
  if (guest.beats?.fresh !== false || !("id" in message)) return undefined;
  const { id } = message;
  if (message.type === "call") return tell(guest, { type: "answer", id, done: false });
  return tell(guest, { type: "input", id, became: "notReady" });
}
