// The listed pages that asked for a password, by the tab each stands in (ARCHITECTURE §6.6). A page
// the person has read there once they signed in is that row's, though the site led to another
// address of its own.
import { asksSignIn, type PageAt } from "@applycalm/core/look-pages";
import type { LookHere } from "../shared/find-jobs.ts";
import type { PageHold } from "./find-hold.ts";
import { readDrawn } from "./find-open.ts";
import type { OpenPage } from "./find-page.ts";
import type { Workspace } from "./workspace.ts";

interface SignInOptions {
  readonly workspace: Workspace;
  readonly changed: () => void;
}

interface Row {
  readonly search: string;
  readonly row: number;
  /** The sites it may be read at: the one listed, and the one that asked. */
  readonly hosts: readonly string[];
}

/** How long a listed page may take to draw its fields once it has loaded, in milliseconds. */
const DRAWN_MS = 2000;

/** The page the app opened just now, or whose way on it pressed. */
interface Led {
  readonly hold: Pick<PageHold, "stands">;
  readonly stop: AbortSignal;
  /** How often it is looked at, and for how long, which a test sets. */
  readonly wait?: number;
  readonly most?: number;
}

/**
 * Whether a page whose address is private asks for a password, as one a site sends the person to
 * before its list does. Nothing else of it is looked at, and it is never read.
 */
export async function leadsToSignIn(
  { asksSignIn: asks, agentAtWork }: Pick<OpenPage, "asksSignIn" | "agentAtWork">,
  led: Led | undefined,
): Promise<boolean> {
  if (agentAtWork) return false;
  if (led === undefined) return asks();
  const once = async () => ({ refused: (await asks()) ? "signIn" : "unreadable" }) as const;
  const { hold, ...pace } = led;
  const found = await readDrawn(once, hold, { most: DRAWN_MS, ...pace });
  return "refused" in found && found.refused === "signIn";
}

const hostOf = (address: string) => new URL(address).host;

export function signIns({ workspace, changed }: SignInOptions) {
  const rows = new WeakMap<object, Row>();
  return {
    /** Notes that `page`, the listed one `ask` names, asks for one. */
    notes: async (
      { search, page: listed }: Pick<LookHere, "search" | "page">,
      page: Pick<OpenPage, "tab" | "address">,
    ): Promise<void> => {
      if (search === null || listed === null) return;
      const row = Number(listed);
      const address = await workspace(asksSignIn(Number(search), row));
      if (address === undefined) return;
      rows.set(page.tab, { search, row, hosts: [page.address, address].map(hostOf) });
      changed();
    },
    /** Which of the pages `page` is as it is read for `ask`, or may be after a sign-in. */
    placeOf: (
      { search, page: listed }: LookHere,
      page: Pick<OpenPage, "tab" | "address">,
    ): Pick<PageAt, "row" | "after"> => {
      if (listed !== null) return { row: Number(listed) };
      const at = rows.get(page.tab);
      const same = at?.search === search && at.hosts.includes(hostOf(page.address));
      return same ? { after: at.row } : {};
    },
  };
}
