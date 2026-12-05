import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import { type LatestMoves, latestMoves, latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { Applications } from "./Applications.tsx";
import type { SavedCv } from "./Record.tsx";
import { atWork, hrefOf, keptOf, listedOf } from "./live-record.ts";

// The record reads its CV only when the person asks to see it.
const SAVED_CV: SavedCv = {
  read: (application) => window.applycalm.savedCv(application),
  showFile: (application) => window.applycalm.showCvFile(application),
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
 * What the page shows, read when it opens, when another row is chosen and when any application
 * changes, as a move the person made on a row they left. The main process asks whether the chosen
 * one's posting is still open, and the page reads it again when it closed (ARCHITECTURE §6.3).
 * A move begun before another row is chosen, or the page left, leads no more.
 */
function useApplications(chosen: string | undefined, moves: LatestMoves): Loaded | undefined {
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  useEffect(() => {
    moves.shown();
    const reads = latestReads(setLoaded);
    const load = () => reads.read(() => readApplications(chosen));
    void load();
    if (chosen !== undefined) void window.applycalm.checkPosting(chosen);
    const stop = window.applycalm.onJobChanged(() => void load());
    return () => {
      moves.shown();
      reads.stop();
      stop();
    };
  }, [chosen, moves]);
  return loaded;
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
  // A move that ends after the person chose another row, or moved again, leaves the page as it is.
  const [moves] = useState(latestMoves);
  const loaded = useApplications(selectedId, moves);
  const untitled = t("start.newApplication");
  const rows = loaded !== undefined && "rows" in loaded ? loaded : undefined;
  const applications = useMemo(
    () => rows?.rows.map((row) => listedOf(row, untitled)),
    [rows, untitled],
  );
  // A record read for another row stays hidden until the chosen one's is read.
  const record = rows?.record?.application.id === selectedId ? rows?.record : undefined;
  // The page reads the rows again as the main process tells of the change.
  const move = async (status: Status) => {
    const moving = selectedId;
    if (moving === undefined) return;
    const leads = moves.begin();
    const kept = await window.applycalm.moveApplication({ application: moving, status });
    if (kept && leads() && atWork(status)) location.hash = `#workspace/${moving}`;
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
