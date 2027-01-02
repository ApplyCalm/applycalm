// One connected phone, as phone-guests.ts keeps it, and the end of its connection.
import type { ComputerEnd } from "@applycalm/core/phone-link/link";
import type { Computer } from "@applycalm/core/phone-link/messages";
import type { Beats } from "./phone-beat.ts";
import { FileParts } from "./phone-file.ts";
import type { PhoneSeat } from "./phone-seat.ts";
import type { CameTo } from "./phone-socket.ts";

export interface Guest {
  /** Its place among all who called, so the newer of two connections is known. */
  readonly call: number;
  readonly end: ComputerEnd;
  readonly known: () => void;
  readonly at: CameTo | undefined;
  /** Tells how old its words are, for a phone that came through ApplyCalm's own server. */
  readonly beats: Beats | undefined;
  /** The key it holds, once the connection is open. */
  key: Uint8Array | undefined;
  /** Its number, once it is known as a phone the person allowed. */
  phone: number | undefined;
  /** What it heard last of being allowed. Before that it may hear nothing else. */
  welcome: Computer | undefined;
  /** The "Needs you" list and the open tabs as it heard them last. */
  needs: string | undefined;
  tabs: string | undefined;
  /** What it does in the live tab, once it is allowed. */
  seat: PhoneSeat | undefined;
  /** The file it is sending, which goes with the connection. */
  readonly parts: FileParts;
  gone: boolean;
}

/** A caller that said nothing yet. */
export const newGuest = (
  caller: Pick<Guest, "call" | "end" | "known" | "at" | "beats">,
): Guest => ({
  ...caller,
  key: undefined,
  phone: undefined,
  welcome: undefined,
  needs: undefined,
  tabs: undefined,
  seat: undefined,
  parts: new FileParts(),
  gone: false,
});

/** Takes the live tab from a phone that is gone, and drops what came of a file it was sending. */
export function leavesTab(guest: Guest): void {
  guest.gone = true;
  guest.beats?.end();
  guest.parts.drop();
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

/** Whether both hold the key of one phone. */
export const sameKey = ({ key: one }: Guest, { key: other }: Guest): boolean =>
  one !== undefined && other !== undefined && Buffer.compare(one, other) === 0;

/** Sends `message`, unless the phone is gone. */
export async function tell(
  { end, gone }: Guest,
  message: Parameters<ComputerEnd["send"]>[0],
): Promise<void> {
  if (!gone) await end.send(message);
}
