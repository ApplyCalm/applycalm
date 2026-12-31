// What a phone the person allowed hears first on each connection (ARCHITECTURE §8).
import { nameOfPhone } from "@applycalm/core/paired-devices";
import type { Computer } from "@applycalm/core/phone-link/messages";
import type { PhoneMeeting } from "./phone-meeting.ts";
import type { Workspace } from "./workspace.ts";

interface Told {
  readonly workspace: Workspace;
  /** Where the phones away from home meet this computer, in a build that knows the server. */
  readonly meeting: Pick<PhoneMeeting, "keyFor"> | undefined;
}

/**
 * Where this computer is and what it carries out, its time now, what it calls the phone `id`, and
 * the phone's key for ApplyCalm's own server while the person has that on.
 */
export async function welcomeOf(
  { workspace, meeting }: Told,
  place: Computer,
  id: number,
): Promise<Computer> {
  const phone = await workspace(nameOfPhone(id));
  const meet = await meeting?.keyFor(id);
  return { ...place, now: Date.now(), phone, ...(meet === undefined ? {} : { meet }) };
}
