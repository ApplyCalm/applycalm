// One connected phone, as phone-guests.ts keeps it, and the end of its connection.
import type { ComputerEnd } from "@applycalm/core/phone-link/link";
import type { PhoneSeat } from "./phone-seat.ts";

export interface Guest {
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
  /** The "Needs you" list and the open tabs as it heard them last. */
  needs: string | undefined;
  tabs: string | undefined;
  /** What it does in the live tab, once it is allowed. */
  seat: PhoneSeat | undefined;
  gone: boolean;
}

/** Takes the live tab from a phone that is gone. */
export function leavesTab(guest: Guest): void {
  guest.gone = true;
  const { seat } = guest;
  guest.seat = undefined;
  seat?.end();
}

/** Ends a connection, and lets nothing it still asked for happen. */
export function cut(guest: Guest): void {
  leavesTab(guest);
  guest.end.end();
}

/** Asked again after a wait, in which the phone can have left. */
export const isGone = ({ gone }: Guest): boolean => gone;

/** Sends `message`, unless the phone is gone. */
export async function tell(
  { end, gone }: Guest,
  message: Parameters<ComputerEnd["send"]>[0],
): Promise<void> {
  if (!gone) await end.send(message);
}
