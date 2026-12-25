// What a phone the person allowed hears first on each connection (ARCHITECTURE §8).
import { nameOfPhone } from "@applycalm/core/paired-devices";
import type { Computer } from "@applycalm/core/phone-link/messages";
import { CALLS_LISTED } from "./phone-calls.ts";
import type { Workspace } from "./workspace.ts";

/** Where this computer is, what it carries out, its time now and what it calls the phone `id`. */
export async function welcomeOf(
  workspace: Workspace,
  place: Computer,
  id: number,
): Promise<Computer> {
  const phone = await workspace(nameOfPhone(id));
  return { ...place, calls: CALLS_LISTED, now: Date.now(), phone };
}
