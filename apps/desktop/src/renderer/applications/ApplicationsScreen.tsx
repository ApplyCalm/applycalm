import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import { latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { Applications } from "./Applications.tsx";
import type { SavedCv } from "./Record.tsx";
import { atWork, hrefOf, keptOf, listedOf } from "./live-record.ts";

// The record reads its CV only when the person asks to see it.
const SAVED_CV: SavedCv = {
  read: (application) => window.applycalm.savedCv(application),
  shown: false,
};

type Loaded =
  | {
      readonly rows: readonly ListedApplication[];
      readonly record?: KeptRecord;
      /** When the rows were read, which each row's last change counts from. */
      readonly now: Date;
    }
  | { readonly failed: true };

/**
 * The workspace's applications, and the record of the one `chosen` when the agent does not work on
 * it. A failed read says so on the page, and its cause goes to the console.
 */
async function readApplications(chosen: string | undefined): Promise<Loaded> {
  try {
    const rows = await window.applycalm.listApplications();
    const row = rows.find((candidate) => candidate.id === chosen);
    if (row === undefined || atWork(row.status)) return { rows, now: new Date() };
    return { rows, record: await window.applycalm.getRecord(row.id), now: new Date() };
  } catch (error) {
    console.error(error);
    return { failed: true };
  }
}

/**
 * What the page shows, read when it opens and when another row is chosen, and the way to set it.
 * The main process asks whether the chosen one's posting is still open, and the page reads it
 * again when it closed (ARCHITECTURE §6.3).
 */
function useApplications(chosen: string | undefined) {
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  useEffect(() => {
    const reads = latestReads(setLoaded);
    const load = () => reads.read(() => readApplications(chosen));
    void load();
    if (chosen !== undefined) void window.applycalm.checkPosting(chosen);
    const stop = window.applycalm.onJobChanged((changed) => {
      if (changed === chosen) void load();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [chosen]);
  return [loaded, setLoaded] as const;
}

/** The Applications page on the workspace's own applications, with the chosen one's record. */
export function ApplicationsScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const { t } = useTranslation();
  const [opened] = useState(() => new Date());
  const selectedId = route.split("/")[1];
  const [loaded, setLoaded] = useApplications(selectedId);
  const untitled = t("start.newApplication");
  const rows = loaded !== undefined && "rows" in loaded ? loaded : undefined;
  const applications = useMemo(
    () => rows?.rows.map((row) => listedOf(row, untitled)),
    [rows, untitled],
  );
  // A record read for another row stays hidden until the chosen one's is read.
  const record = rows?.record?.application.id === selectedId ? rows?.record : undefined;
  // The row shown now, and none once the page left, so a move that ends after the person chose
  // another row leaves the page as they left it.
  const shownRow = useRef<string | undefined>(undefined);
  useEffect(() => {
    shownRow.current = selectedId;
    return () => {
      shownRow.current = undefined;
    };
  }, [selectedId]);
  const move = async (status: Status) => {
    const moving = selectedId;
    if (moving === undefined) return;
    await window.applycalm.moveApplication({ application: moving, status });
    if (shownRow.current !== moving) return;
    if (atWork(status)) location.hash = `#workspace/${moving}`;
    else {
      const read = await readApplications(moving);
      if (shownRow.current === moving) setLoaded(read);
    }
  };
  return (
    <Applications
      route={route}
      applications={applications}
      readFailed={loaded !== undefined && "failed" in loaded}
      now={rows?.now ?? opened}
      selectedId={selectedId}
      kept={record === undefined ? undefined : keptOf(record, untitled)}
      savedCv={SAVED_CV}
      onMove={(status) => {
        void move(status);
      }}
      hrefOf={hrefOf}
      state={state}
    />
  );
}
