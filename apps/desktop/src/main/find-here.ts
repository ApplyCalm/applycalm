// The page a press of the person's has read (ARCHITECTURE §6.6): what speaks against it, the yes its
// site needs, and what it shows.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { allAddresses } from "@applycalm/core/found-jobs";
import { lookOf } from "@applycalm/core/job-looks";
import { agreeToSite, siteAgreed } from "@applycalm/core/look-sites";
import { Effect } from "effect";
import { type LookHere, type LookRefused, onePage } from "../shared/find-jobs.ts";
import { searchNumber } from "../shared/searches.ts";
import type { FindFlowOptions } from "./find-flow.ts";
import type { Opened } from "./find-listed.ts";
import { readDrawn } from "./find-open.ts";
import { type Held, type OpenPage, refusalOf } from "./find-page.ts";
import { leadsToSignIn } from "./find-sign-in.ts";
import { watched } from "./find-watch.ts";
import { stillShown } from "./stand-in.ts";

export const refused = (why: LookRefused) => ({ kind: "refused", why }) as const;

/** The search a press reads into, or nothing for a new one or one the person removed meanwhile. */
export const openLook = (search: number | null) =>
  search === null
    ? Effect.succeed(undefined)
    : Effect.catchTag(lookOf(search), "SearchNotFound", () => Effect.succeed(undefined));

/** Reads `page`, whose site the person said yes for, or says why there is no list of theirs. */
async function readsFirst(page: OpenPage, had: ReadonlySet<string>, opened: Opened | undefined) {
  const reads = () => page.read(had);
  const read = await (opened === undefined ? reads() : readDrawn(reads, opened.hold, opened));
  if ("refused" in read)
    return read.refused === "signIn" ? ({ kind: "signIn", page } as const) : refused(read.refused);
  // The page can move on by itself while it is read, to one the person said no yes for.
  const moved = refusalOf(read.address);
  if (moved !== undefined) return refused(moved);
  if (!onConfirmedSite(read.address, [page.address])) return refused("unreadable");
  return { kind: "read", read } as const;
}

/** What came of a press on a page: its list, the card of its site, or why it is not read. */
export type PageHere = Awaited<ReturnType<typeof readHere>>;
/** A page read, with the tab its list stands in. */
export type HereRead = Extract<PageHere, { readonly kind: "read" }>;

/** Reads the page on show, once nothing speaks against it and the person said yes for its site. */
export async function readHere(
  options: FindFlowOptions,
  { search, agreed, more }: LookHere,
  opened: Opened | undefined,
) {
  const { workspace, page: onShow, agentOf } = options;
  const page = onShow();
  const why = page === undefined ? "noPage" : refusalOf(page.address);
  if (page === undefined || why === "noPage") return refused("noPage");
  if (why === "keptOff") return refused(why);
  if (why !== undefined)
    return (await leadsToSignIn(page, opened)) ? ({ kind: "signIn", page } as const) : refused(why);
  const look = await workspace(openLook(searchNumber(search)));
  if (more && (!look?.pageUrl || !onePage(page.address, look.pageUrl))) return refused("otherPage");
  if (page.agentAtWork) return refused("agentAtWork");
  const site = new URL(page.address).host;
  // A card that named another AI than the one at work now is asked again.
  const says = agreed?.site === site && stillShown(agentOf(undefined), agreed.to);
  if (says) await workspace(agreeToSite(site));
  else if (!(await workspace(siteAgreed(site)))) {
    if (await page.asksSignIn()) return { kind: "signIn", page } as const;
    const { title, address } = page;
    return { kind: "ask", site, title, address } as const;
  }
  const had = allAddresses(look?.jobs ?? []);
  // From here on the person's press in the page counts, also while it is read for the first time.
  const watch = page.watches();
  const first = await watched(
    watch,
    () => readsFirst(page, had, opened),
    ({ kind }) => kind === "read",
  );
  if (first.kind !== "read") return first;
  const { read } = first;
  // What the page showed is in the list, so the press asks for what comes after it.
  // The person may have shown more there themselves, which a turn reads first.
  const { read: shown, left } = read.page.standing(had);
  const isKnown = look?.pageRead === true && look.pageUrl === read.address;
  const known = more && isKnown && shown > 0 && left === 0;
  return { kind: "read", read, site, page, watch, later: more, known } as const;
}

/**
 * Follows the list the look read, in the tab `stays` leaves it in. What keeps it from a tab of its
 * own is told, and then the person shows more of it themselves.
 */
export const followsFrom =
  ({ failed }: Pick<FindFlowOptions, "failed">, stays: Promise<Held | undefined>) =>
  async (address: string) => {
    try {
      return (await stays)?.follow(address);
    } catch (error) {
      failed(error);
      return undefined;
    }
  };
