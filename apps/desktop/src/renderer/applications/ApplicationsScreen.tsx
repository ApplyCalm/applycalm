import { useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { type LatestMoves, latestMoves, latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { Applications, type ApplicationsControls } from "./Applications.tsx";
import type { SavedCv } from "./Record.tsx";
import { atWork, hrefOf, keptOf, listedOf } from "./live-record.ts";
import { useApplicationSearch } from "./search.ts";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// The record reads its CV only when the person asks to see it.
const SAVED_CV: SavedCv = {
  read: (application) => window.applycalm.savedCv(application),
  showFile: (application) => window.applycalm.showCvFile(application),
  readPdf: (application) => window.applycalm.savedCvPdf(application),
  shown: false,
};

type Loaded =
  | {
      readonly rows: readonly ListedApplication[];
      readonly states: readonly ThreadState[];
      readonly record?: KeptRecord;
      /** When the rows were read, which each row's last change counts from. */
      readonly now: Date;
    }
  | { readonly failed: true };

async function readApplications(chosen: string | undefined): Promise<Loaded> {
  try {
    const [rows, states] = await Promise.all([
      window.applycalm.listApplications(),
      window.applycalm.listThreadStates(),
    ]);
    const row = rows.find((candidate) => candidate.id === chosen);
    if (row === undefined) return { rows, states, now: new Date() };
    return { rows, states, record: await window.applycalm.getRecord(row.id), now: new Date() };
  } catch (error) {
    console.error(error);
    return { failed: true };
  }
}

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

function useThreadControls(
  selectedId: string | undefined,
  rows: Extract<Loaded, { readonly rows: readonly ListedApplication[] }> | undefined,
  fallbackNow: Date,
): ApplicationsControls {
  const [query, setQuery] = useState("");
  const { matchedIds, searchFailed } = useApplicationSearch(query);
  const pinnedIds = useMemo(
    () => new Set((rows?.states ?? []).filter((s) => s.pinned).map((s) => s.applicationId)),
    [rows],
  );
  const snoozedIds = useMemo(() => {
    const nowMs = Math.max(rows?.now.getTime() ?? 0, fallbackNow.getTime());
    return new Set(
      (rows?.states ?? [])
        .filter((s) => s.snoozedUntil !== null && Date.parse(s.snoozedUntil) > nowMs)
        .map((s) => s.applicationId),
    );
  }, [rows, fallbackNow]);
  const threadActions =
    selectedId === undefined
      ? undefined
      : {
          pinned: pinnedIds.has(selectedId),
          snoozed: snoozedIds.has(selectedId),
          onTogglePin: () => {
            void window.applycalm
              .setPinned({ application: selectedId, pinned: !pinnedIds.has(selectedId) })
              .catch(console.error);
          },
          onToggleSnooze: () => {
            const until = snoozedIds.has(selectedId)
              ? null
              : new Date(Date.now() + ONE_DAY_MS).toISOString();
            void window.applycalm
              .setSnoozed({ application: selectedId, until })
              .catch(console.error);
          },
        };
  return {
    query,
    onQuery: setQuery,
    matchedIds,
    searchFailed,
    pinnedIds,
    snoozedIds,
    threadActions,
  };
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
  const [moves] = useState(latestMoves);
  const loaded = useApplications(selectedId, moves);
  const untitled = t("start.newApplication");
  const rows = loaded !== undefined && "rows" in loaded ? loaded : undefined;
  const applications = useMemo(
    () => rows?.rows.map((row) => listedOf(row, untitled)),
    [rows, untitled],
  );
  const record = rows?.record?.application.id === selectedId ? rows?.record : undefined;
  const controls = useThreadControls(selectedId, rows, useFrameData().now);
  const address = useContext(PageAddressContext);
  const move = async (status: Status) => {
    const moving = selectedId;
    if (moving === undefined) return;
    const leads = moves.begin();
    const kept = await window.applycalm.moveApplication({ application: moving, status });
    if (kept && leads() && atWork(status)) address.go(`#workspace/${moving}`);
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
      controls={controls}
      onMove={(status) => {
        void move(status);
      }}
      hrefOf={hrefOf}
      state={state}
    />
  );
}
