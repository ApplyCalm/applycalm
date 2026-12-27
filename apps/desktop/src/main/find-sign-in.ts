// The listed pages that asked for a password, by the tab each stands in (ARCHITECTURE §6.6). A page
// the person has read there once they signed in is that row's, though the site led to another
// address of its own.
import { asksSignIn } from "@applycalm/core/look-pages";
import type { LookHere } from "../shared/find-jobs.ts";
import type { OpenPage } from "./find-page.ts";
import type { Workspace } from "./workspace.ts";

interface SignInOptions {
  readonly workspace: Workspace;
  /** The page on show, or none. */
  readonly page: () => OpenPage | undefined;
  readonly changed: () => void;
}

interface Row {
  readonly search: string;
  readonly row: number;
  /** The sites it may be read at: the one listed, and the one that asked. */
  readonly hosts: readonly string[];
}

const hostOf = (address: string) => new URL(address).host;

export function signIns({ workspace, page: onShow, changed }: SignInOptions) {
  const rows = new WeakMap<object, Row>();
  return {
    /** Notes that the listed page `ask` names, which is on show, asks for one. */
    notes: async ({ search, page: listed }: LookHere): Promise<void> => {
      const shown = onShow();
      if (search === null || listed === null || shown === undefined) return;
      const row = Number(listed);
      const address = await workspace(asksSignIn(Number(search), row));
      if (address === undefined) return;
      rows.set(shown.tab, { search, row, hosts: [shown.address, address].map(hostOf) });
      changed();
    },
    /** The row of the pages that `page` is, as it is read for `ask`, or none. */
    rowOf: (
      { search, page: listed }: LookHere,
      page: Pick<OpenPage, "tab" | "address">,
    ): number | undefined => {
      if (listed !== null) return Number(listed);
      const at = rows.get(page.tab);
      const same = at?.search === search && at.hosts.includes(hostOf(page.address));
      return same ? at.row : undefined;
    },
  };
}
