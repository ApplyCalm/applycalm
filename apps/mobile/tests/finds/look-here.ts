// A phone with one search for jobs open, against the real connection. The test plays the computer.
// Made-up data only (AGENTS.md, rule 8).
import type { PhoneFound, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import { type CallName, FIRST_CALLS, type NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import type { LookShown, OpenLook } from "../../src/finds/open-look.ts";
import { LookDesk } from "../../src/finds/look-desk.ts";
import {
  connection,
  type Here,
  here,
  NAME,
  needs,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callsOf, callTo } from "../../../../packages/core/tests/phone-side/open-here.ts";

const FIND_CALLS = [
  ...FIRST_CALLS,
  "listLooks",
  "getLook",
  "lookAgain",
  "stopLook",
  "sayNo",
  "seeLook",
  "startChosen",
];
export const job = (id: string, more: Partial<PhoneFound> = {}): PhoneFound => ({
  id,
  title: `Map editor ${id}`,
  company: "Kestrel Maps",
  place: "Berlin",
  pay: "",
  group: "good",
  missing: [],
  fits: null,
  gap: null,
  cv: null,
  application: null,
  came: null,
  no: false,
  fresh: false,
  sites: [{ site: "jobs.example.com", address: `https://jobs.example.com/job/${id}` }],
  ...more,
});
export const AGENT = { provider: "claude", model: "claude/opus" } as const;
export const look = (jobs: readonly PhoneFound[], more: Partial<PhoneLook> = {}): PhoneLook => {
  const of = (group: PhoneFound["group"]) => jobs.filter((one) => one.group === group).length;
  return {
    id: "2",
    name: "Maps, Berlin",
    now: "ended",
    site: "jobs.example.com",
    lookedAt: "2026-12-27T08:00:00.000Z",
    endedAt: "2026-12-27T08:01:00.000Z",
    at: null,
    of: null,
    found: 0,
    problem: null,
    resetsAt: null,
    goesOn: null,
    again: true,
    missed: [],
    filters: [],
    counts: { good: of("good"), look: of("look"), open: of("open"), out: of("out") },
    jobs,
    agent: AGENT,
    ...more,
  };
};
/** What waits, with a change of the searches, the `at`th since the computer started. */
export const changed = (at: number): NeedsYou => ({ ...needs(), newJobs: { at, fresh: [] } });

/** A phone that is allowed by a computer which carries out `calls`. */
export async function allowed(at: Here, calls: readonly string[] = FIND_CALLS): Promise<Guest> {
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest();
  await until(() => guest.heard.length > 0);
  await guest.end.allow({ ...at.computer.place, calls });
  await connection(at.link, "open");
  return guest;
}

/** The phone comes back after its connection ended. */
export async function comesBack(at: Here, count = 2): Promise<Guest> {
  at.link.back();
  at.link.front();
  const guest = await at.computer.guest(count);
  await guest.end.allow({ ...at.computer.place, calls: FIND_CALLS });
  await connection(at.link, "open");
  return guest;
}

/** Answers the `count`th call of `name` that `guest` hears, and gives what it asked. */
export async function answers(
  guest: Guest,
  [name, count]: readonly [CallName, number],
  value?: Schema.Json | PhoneLook,
) {
  const call = await callTo(guest, name, count);
  const said = value === undefined ? {} : { value };
  await guest.end.send({ type: "answer", id: call.id, done: true, ...said });
  return call.input;
}

/**
 * Ends once the phone carried out all that `guest` sent it, and `guest` heard every call that made.
 * An answer comes after what was sent before it, and a call after those before it.
 */
export async function carriedOut({ link }: Here, guest: Guest): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    const last = link.ask("stopLook", "9");
    await answers(guest, ["stopLook", callsOf(guest, "stopLook").length + 1]);
    await last;
  }
}

interface Opened {
  readonly at: Here;
  readonly guest: Guest;
  readonly open: OpenLook;
  readonly shown: (fits: (shown: LookShown) => boolean) => Promise<LookShown>;
}

/** Runs `body` with the search read as `first` and before the person. */
export const openedLook = (
  first: PhoneLook,
  body: (opened: Opened) => Promise<void>,
): Promise<void> =>
  here(async (at) => {
    const guest = await allowed(at);
    const open = new LookDesk(at.link, at.clock).look("2");
    const close = open.listen(() => undefined);
    const shown = (fits: (shown: LookShown) => boolean) =>
      until(() => (fits(open.shown()) ? open.shown() : undefined));
    try {
      await answers(guest, ["getLook", 1], first);
      await shown(({ old }) => !old);
      await body({ at, guest, open, shown });
    } finally {
      close();
    }
  });
