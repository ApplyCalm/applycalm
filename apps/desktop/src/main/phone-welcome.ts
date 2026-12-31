// What a phone the person allowed hears first on each connection (ARCHITECTURE §8).
import { nameOfPhone } from "@applycalm/core/paired-devices";
import type { Computer } from "@applycalm/core/phone-link/messages";
import type { Workspace } from "./workspace.ts";

/** Where this computer is and what it carries out, its time now and what it calls the phone `id`. */
export async function welcomeOf(
  workspace: Workspace,
  place: Computer,
  id: number,
): Promise<Computer> {
  const phone = await workspace(nameOfPhone(id));
  return { ...place, now: Date.now(), phone };
}
