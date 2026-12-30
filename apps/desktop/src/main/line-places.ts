// How many applications the agent works on side by side, and the website each is on. Two agents on
// one website share its sign-in and its cookies, so one waits for the other (T3_FEATURES §2).
import { siteOf } from "@applycalm/browser-engine/guard/site";
import { workPages } from "@applycalm/core/work-pages";
import type { Workspace } from "./workspace.ts";

/** The end of the host of the page at `address`, as `domainsOf` of reach.ts has it for a tab. */
export const domainAt = (address: string): string | undefined =>
  siteOf(address)?.split(/[/:]+/)[1]?.split(".").slice(-2).join(".");

export interface PlaceOptions {
  readonly workspace: Workspace;
  /** How many applications may be at work at once, asked at each start. One without it. */
  readonly places?: (() => number) | undefined;
}

/** The applications at work: how many chains of turns of each are not over, and their websites. */
export function linePlaces({ workspace, places = () => 1 }: PlaceOptions) {
  const chains = new Map<number, number>();
  // One still searched for by its words is on none.
  const sites = new Map<number, string>();
  /** The website each of `applications` is worked on at, as its own records say. */
  const sitesOf = async (applications: readonly number[]): Promise<ReadonlyMap<number, string>> => {
    const pages = await workspace(workPages(applications));
    return new Map(
      [...pages].flatMap(([application, page]) => {
        const site = domainAt(page);
        return site === undefined ? [] : [[application, site]];
      }),
    );
  };
  return {
    chains,
    sitesOf,
    siteOf: async (application: number) => (await sitesOf([application])).get(application),
    /** Whether one more application may be at work. */
    placeLeft: () => chains.size < places(),
    /** The application at work on `site` beside `application`, if one is. */
    besideOn: (application: number, site: string | undefined): number | undefined =>
      site === undefined
        ? undefined
        : [...sites].find(([one, at]) => one !== application && at === site)?.[0],
    /** Counts a chain of `application`, and answers whether it left another website by that. */
    count: (application: number, site?: string): boolean => {
      chains.set(application, (chains.get(application) ?? 0) + 1);
      const before = sites.get(application);
      if (site !== undefined) sites.set(application, site);
      return site !== undefined && before !== undefined && before !== site;
    },
    /** Whether that was the last chain of `application`. */
    ends: (application: number): boolean => {
      const others = (chains.get(application) ?? 1) - 1;
      chains.set(application, others);
      if (others > 0) return false;
      chains.delete(application);
      sites.delete(application);
      return true;
    },
  };
}
