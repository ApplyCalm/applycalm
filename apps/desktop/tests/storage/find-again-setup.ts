// A search whose lists were read once, for the tests of a look again at them. Made-up data only
// (AGENTS.md, rule 8).
import { agreeToSite } from "@applycalm/core/look-sites";
import { addEntry } from "@applycalm/core/profile";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { PageRead } from "../../src/main/find-page.ts";
import type { LookHere } from "../../src/shared/find-jobs.ts";
import {
  ENTRY,
  flowOn,
  type Given,
  gives,
  HERE,
  judged,
  LIST,
  pageOf,
  SITE,
  started,
} from "./find-flow-setup.ts";

export const ORCHARD = "https://orchard.example.com/jobs";
export const SAFFRON = "https://saffron.example.com/jobs";
export const turn = (call: Parameters<typeof fakeHarness>[0][number]) => () => fakeHarness([call]);
export const NOTHING = turn(gives(0));

/** The jobs each list shows now, by their numbers. Each site has its own. */
export type Shows = Record<string, readonly number[]>;
export const jobOn = (address: string) => (job: number) =>
  `${new URL(address).origin}/job/${String(job)}`;
/** A job of another kind of address from its third on. */
export const odd = (job: number) =>
  `https://${SITE}/${job > 2 ? "view/a/b/" : "job/"}${String(job)}`;

export const lists = (shows: Shows): NonNullable<Given["behind"]> =>
  Object.fromEntries(
    Object.entries(shows).map(([address, jobs]) => [
      address,
      {
        address,
        read: (had: ReadonlySet<string>) =>
          Promise.resolve(pageOf(jobs, { address, had, at: jobOn(address) })),
      },
    ]),
  );

/** A search whose lists were read once, each with the jobs of `first`, and then show `shows`. */
export async function searched(first: Shows, given: Given = {}) {
  const shows: Record<string, readonly number[]> = { ...first };
  /** What the first list of a look again is instead, once a test sets it. */
  const other: { read?: (had: ReadonlySet<string>) => PageRead } = {};
  const addresses = Object.keys(first);
  let [on, isNextDay] = [LIST, false];
  const made = await flowOn({
    follows: true,
    ...given,
    // On the first day each list ends at its first part.
    shows: (...ask) => (isNextDay && given.shows ? given.shows(...ask) : { ends: "end" }),
    turns: [
      ...Object.values(first).flatMap(({ length }) => [turn(gives(length)), turn(judged(length))]),
      ...(given.turns ?? []),
    ],
    page: {
      read: (had) => {
        const address = made.seen.onShow ?? on;
        const list = pageOf(shows[address] ?? [], { address, had, at: jobOn(address) });
        return Promise.resolve(address === LIST ? (other.read?.(had) ?? list) : list);
      },
      ...given.page,
    },
  });
  const { flow, look, workspace, seen } = made;
  await workspace(addEntry(ENTRY));
  for (const address of addresses) await workspace(agreeToSite(new URL(address).host));
  let search = 0;
  for (const address of addresses) {
    on = address;
    seen.address = address;
    const ask = { ...HERE, agreed: null, search: search === 0 ? null : String(search) };
    search = started(await flow.here(ask));
    await look(search);
  }
  isNextDay = true;
  seen.address = undefined;
  seen.shown = 0;
  seen.told.length = 0;
  const again: LookHere = {
    ...HERE,
    search: String(search),
    wishes: [],
    agreed: null,
    again: true,
  };
  return { ...made, search, shows, other, again };
}
