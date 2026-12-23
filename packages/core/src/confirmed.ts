// The sites the person confirmed for an application, read from its site cards and their answers
// (ARCHITECTURE §4.4 and §4.5).
import type { RunEvent } from "./run-events.ts";
import type { StoredRun } from "./runs.ts";

/** The sites a fill of an application may type on and open, and the form it starts on (§4.4). */
export interface ConfirmedSite {
  /** The last card but a frame's confirmed on a host still held, or with none the last confirmed. */
  readonly form: string | undefined;
  /** The address of the last card confirmed on each host the person still holds, oldest first. */
  readonly sites: readonly string[];
}

/**
 * The site cards confirmed in `runs`, on `hosts`, those the person still holds. Without `boards`
 * they are the employer's own pages alone, with no board's and no frame's.
 */
export function confirmedOf(
  runs: readonly StoredRun[],
  hosts: string[],
  boards = true,
): ConfirmedSite {
  const held = new Set(hosts);
  let shown: Extract<RunEvent, { kind: "site" }> | undefined;
  const confirmed = new Map<string, string>();
  const framed = new Set<string>();
  // A site ask waits alone, so the answer after an ask is that ask's. A no unconfirms its host.
  for (const event of runs.flatMap((each) => each.events)) {
    if (event.kind === "site") shown = event;
    else if (event.kind === "siteAnswer" && shown !== undefined) {
      confirmed.delete(shown.domain);
      framed.delete(shown.domain);
      const own = !shown.board && !shown.framed;
      if (!event.confirmed || !(boards || own)) continue;
      confirmed.set(shown.domain, shown.address);
      if (shown.framed) framed.add(shown.domain);
    }
  }
  const all = [...confirmed];
  const on = all.filter(([domain]) => held.has(domain));
  // A frame is part of the form's page, so the form never starts on it.
  const formIn = (cards: typeof all) => cards.findLast(([domain]) => !framed.has(domain))?.[1];
  // With every host revoked the last card stays, so the guard refuses it and the agent hands off.
  return { form: formIn(on) ?? formIn(all), sites: on.map(([, address]) => address) };
}

/** The last of `hosts` whose latest card in `runs` asked about a page of its own, and no frame. */
export const ownHost = (runs: readonly StoredRun[], hosts: readonly string[]) => {
  const cards = runs.flatMap((run) => run.events).filter((event) => event.kind === "site");
  return hosts.findLast((host) => cards.findLast((card) => card.domain === host)?.framed !== true);
};
