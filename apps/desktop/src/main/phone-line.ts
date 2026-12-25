// An entry of the line that a phone asked for, once its turn comes (ARCHITECTURE §8). Minutes or a
// restart can lie between the two, so what the phone may do is asked again.
import type { Waiting } from "@applycalm/core/waiting-line";
import { personHasTab } from "./held-tabs.ts";
import { noteRefused } from "./job-handover.ts";
import type { Asks } from "./job-next.ts";
import type { Current } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import { leavesTab, ownTab } from "./phone-retry.ts";

/**
 * `current` for the turns of the entry `one`. For one a phone asked for, they start only while the
 * person allows it, and those of its Try again only while its tab is free too. `asks` tells whether
 * they allowed it all along since its call, and still allow the phone whose press starts it. No press
 * of an earlier run of the app is known, so after a restart the store alone decides. Nothing once a
 * phone is not allowed: the computer then keeps Try again.
 */
export async function askedInLine(
  runs: Runs,
  { application, phone }: Waiting,
  current: Current,
  { allowed: since, pressed }: Pick<Asks, "allowed" | "pressed">,
): Promise<Current | undefined> {
  if (phone === undefined && pressed === undefined) return current;
  const { workspace, phoneAllowed, heldForms } = runs.options;
  const still = phone === undefined ? () => true : await phoneAllowed?.(phone.id);
  const allowed = () => still?.() === true && since?.() !== false && pressed?.() !== false;
  if (!allowed()) {
    await noteRefused(runs, application);
    return undefined;
  }
  const tab = () => ownTab(application, heldForms, (id) => personHasTab(runs, id));
  const asks = phone?.again === true ? leavesTab(workspace, application, tab) : {};
  const { unsent } = current;
  return Object.assign(() => allowed() && current(), {
    unsent,
    allowed,
    phone: phone?.id,
    ...asks,
  });
}
