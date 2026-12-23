// The computer's code as the camera or the person gives it.
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { isPrivateAddress } from "./private-addresses.ts";

/** The invite in `text`, or undefined when it is no code of ApplyCalm's or names no private address. */
export function readCode(text: string): Invite | undefined {
  const invite = readInvite(text.trim());
  return invite?.hosts.some(isPrivateAddress) === true ? invite : undefined;
}
