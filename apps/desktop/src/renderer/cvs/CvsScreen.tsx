import { useEffect, useMemo, useState } from "react";
import type { CvRow } from "../../shared/cvs.ts";
import type { SettingsState } from "../use-settings.ts";
import { Cvs } from "./Cvs.tsx";
import type { CvItem, CvsView } from "./view.ts";

type Loaded = { readonly rows: readonly CvRow[] } | { readonly failed: true };

const itemOf = (row: CvRow): CvItem => ({
  id: row.id,
  name: row.name,
  language: row.language,
  title: row.title,
  lastUsed: row.lastUsedAt === null ? undefined : new Date(row.lastUsedAt),
});

/** The page's view of the CVs: the one the address names open, or else the one used last. */
function viewOf(rows: readonly CvRow[], id: string | undefined): CvsView {
  const open = rows.find((row) => row.id === id) ?? rows[0];
  return {
    cvs: rows.map(itemOf),
    open:
      open === undefined
        ? undefined
        : { ...itemOf(open), entries: open.entries, printable: open.printable },
  };
}

/** The CVs page on the workspace's own CVs, read once each time the page opens. */
export function CvsScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [now] = useState(() => new Date());
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const rows = await window.applycalm.listCvs();
        if (current) setLoaded({ rows });
      } catch (error) {
        // The page says the CVs could not be read. The cause goes to the console.
        console.error(error);
        if (current) setLoaded({ failed: true });
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, []);
  const id = route.split("/")[1];
  // The view stays the same object while the CVs and the address do, so a sheet draws once.
  const view = useMemo(
    () => (loaded !== undefined && "rows" in loaded ? viewOf(loaded.rows, id) : undefined),
    [loaded, id],
  );
  return (
    <Cvs
      route={route}
      view={view}
      readFailed={loaded !== undefined && "failed" in loaded}
      now={now}
      state={state}
    />
  );
}
