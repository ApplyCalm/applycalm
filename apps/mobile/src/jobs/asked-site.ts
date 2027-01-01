// The page a site card asks about, which the computer opens beside the agent's own, so the person
// looks at the site before they say whose it is.
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

export interface AskedSite {
  readonly application: string;
  readonly domain: string;
  readonly asked: string;
}

/** What became of the press. A lost answer opens nothing here, and a second press opens no second tab. */
export type Opened = "opened" | "failed" | "updateComputer";

export function openedOf(end: CallEnd): Opened {
  if (end.state === "updateComputer") return "updateComputer";
  return end.state === "done" && end.value === true ? "opened" : "failed";
}

export const openAskedSite = async (link: PhoneLink, card: AskedSite): Promise<Opened> =>
  openedOf(await link.ask("openAskedSite", { ...card }));
