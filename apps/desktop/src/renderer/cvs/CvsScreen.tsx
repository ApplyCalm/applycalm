import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from "react";
import type { CvTemplate } from "@applycalm/resume-engine/templates";
import type { CvRow } from "../../shared/cvs.ts";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import { Cvs } from "./Cvs.tsx";
import { addedOn, lastAdded } from "./last-added.ts";
import { type OwnFileActions, thenRead } from "./own-file.ts";
import { templateChoices } from "./template-choice.ts";
import { inEachTemplate } from "./templates.ts";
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
        : {
            ...itemOf(open),
            entries: open.entries,
            printable: open.printable,
            original: open.original,
          },
  };
}

const inTemplate = (row: CvRow, template: CvTemplate): CvRow => ({
  ...row,
  printable: inEachTemplate(row.printable)[template],
});

/** The workspace's CVs, or that they could not be read. */
async function readCvs(): Promise<Loaded> {
  try {
    return { rows: await window.applycalm.listCvs() };
  } catch (error) {
    // The page says the CVs could not be read. The cause goes to the console.
    console.error(error);
    return { failed: true };
  }
}

const rowsOf = (loaded: Loaded | undefined) =>
  loaded !== undefined && "rows" in loaded ? loaded.rows : undefined;

/** Chooses templates on the page whose CVs `setLoaded` holds. */
function choicesOn(setLoaded: Dispatch<SetStateAction<Loaded | undefined>>) {
  const change = (cv: string, to: (row: CvRow) => CvRow) =>
    setLoaded((shown) => {
      const rows = rowsOf(shown);
      return rows === undefined
        ? shown
        : { rows: rows.map((row) => (row.id === cv ? to(row) : row)) };
    });
  return templateChoices({
    save: (id, template) => window.applycalm.chooseCvTemplate({ id, template }),
    show: (cv, template) => change(cv, (row) => inTemplate(row, template)),
    async saved(cv) {
      const read = await readCvs();
      const kept = rowsOf(read)?.find((row) => row.id === cv);
      return () => (kept === undefined ? setLoaded(read) : change(cv, () => kept));
    },
    replaced: (error) => console.error(error),
  });
}

const saving: OwnFileActions = {
  choose: (id, own) => window.applycalm.chooseCvSent({ id, own }),
  add: (id) => window.applycalm.addCvOwnFile(id),
  show: (id) => window.applycalm.showCvOwnFile(id),
};

/** The CVs page on the workspace's own CVs, read as the page opens and as the window comes back to the
 * front, since the person's phone can change a CV meanwhile. */
export function CvsScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const { loaded, setLoaded, again } = useRead(readCvs);
  const [now] = useState(() => new Date());
  useEffect(() => {
    let current = true;
    const load = async () => {
      const read = await readCvs();
      if (!current) return;
      // The CVs on show stay when they can't be read again.
      setLoaded((shown) => ("failed" in read && rowsOf(shown) !== undefined ? shown : read));
    };
    const returned = () => void load();
    window.addEventListener("focus", returned);
    return () => {
      current = false;
      window.removeEventListener("focus", returned);
    };
  }, [setLoaded]);
  const [choose] = useState(() => choicesOn(setLoaded));
  const [ownFile] = useState(() => thenRead(saving, readCvs, setLoaded));
  const [, id, part] = route.split("/");
  // The view stays the same object while the CVs and the address do, so a sheet draws once.
  const view = useMemo(() => {
    const rows = rowsOf(loaded);
    return rows === undefined ? undefined : viewOf(rows, id);
  }, [loaded, id]);
  const open = view?.open;
  return (
    <Cvs
      route={route}
      view={view}
      readAgain={loaded !== undefined && "failed" in loaded ? again : undefined}
      now={now}
      state={state}
      choose={choose}
      added={open && part === "added" ? addedOn(view.cvs, open.id, lastAdded()) : undefined}
      ownFile={ownFile}
    />
  );
}
