import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useSaveJob } from "../frame/job-changes.tsx";
import { offerArchive, pin, putInto, settle, snooze } from "../frame/job-saves.ts";
import { copiesNamed } from "../frame/names.ts";
import { byLink } from "../frame/line-rows.ts";
import type { Change, SaveJob } from "../frame/save-failure.ts";
import { searchOf } from "../frame/search-groups.ts";
import { undos } from "../frame/undo.ts";
import { whyNoCopy } from "../frame/why-no-copy.ts";
import type { Listed } from "../preview/model.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { type LatestMoves, latestMoves, latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { Applications, type ApplicationsControls } from "./Applications.tsx";
import type { ThreadActions } from "./Organize.tsx";
import type { SavedCv } from "./Record.tsx";
import type { RecordingCalls } from "./Recording.tsx";
import { closedBeforeApplying } from "./closed-posting.ts";
import { atRest, atWork, hrefOf, keptOf, listedOf, settledIn, withSteps } from "./live-record.ts";
import { useApplicationSearch } from "./search.ts";
import { followUpDue } from "./follow-up-days.ts";
import { applicationsAt } from "./search-route.ts";
import { useSearchFilter } from "./use-search-filter.ts";
import type { SearchMoves } from "./JobSearchPicker.tsx";

// The record reads its CV only when the person asks to see it.
const SAVED_CV: SavedCv = {
  read: (application) => window.applycalm.savedCv(application),
  showFile: (application) => window.applycalm.showCvFile(application),
  readPdf: (application) => window.applycalm.savedCvPdf(application),
  shown: false,
};
const RECORDING: RecordingCalls = {
  list: (application) => window.applycalm.listRecording(application),
  picture: (application, at) => window.applycalm.recordedPicture({ application, ...at }),
  remove: (application) => window.applycalm.removeRecording(application),
  onChanged: (application, changed) =>
    window.applycalm.onRecordingChanged((of) => {
      if (of === application) changed();
    }),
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

function useApplications(chosen: string | undefined, moves: LatestMoves) {
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const again = useRef<() => Promise<void>>(undefined);
  useEffect(() => {
    moves.shown();
    const reads = latestReads(setLoaded);
    const load = () => reads.read(() => readApplications(chosen));
    again.current = load;
    void load();
    if (chosen !== undefined) void window.applycalm.checkPosting(chosen);
    const stops = [
      window.applycalm.onJobChanged(() => void load()),
      // Removing a job search changes where its applications are.
      window.applycalm.onSearchesChanged(() => void load()),
    ];
    return () => {
      moves.shown();
      reads.stop();
      for (const stop of stops) stop();
    };
  }, [chosen, moves]);
  return { loaded, again: useCallback(async () => again.current?.(), []) };
}

type Rows = Extract<Loaded, { readonly rows: readonly ListedApplication[] }>;

interface Marks extends Pick<ApplicationsControls, "pinnedIds" | "snoozedIds"> {
  /** Why no copy of it can be made now, if so. */
  readonly noCopy: string | undefined;
  /** When its last snooze ends or ended, or null. */
  readonly until: string | null;
  readonly now: Date;
  /** Makes a change, and says so over the page when it can't be saved. */
  readonly saveJob: SaveJob;
}

/** What the record's buttons do to the chosen application. A closed posting settled it for good. */
function threadActionsOf(
  application: Listed,
  { pinnedIds, snoozedIds, noCopy, until: before, now, saveJob }: Marks,
  settledIds: ReadonlySet<string>,
  searches: Omit<SearchMoves, "onMove"> | undefined,
): ThreadActions {
  const { id } = application;
  const save = (what: Change, change: () => Promise<unknown>) =>
    void saveJob(application, what, change);
  const settles = atWork(application.status) && !closedBeforeApplying(application);
  return {
    pinned: pinnedIds.has(id),
    snoozed: snoozedIds.has(id),
    settled: settles ? settledIds.has(id) : undefined,
    rests: atRest(application, settledIds),
    noCopy,
    onTogglePin: () => {
      const pinned = pinnedIds.has(id);
      save(pinned ? "unpinned" : "pinned", () => pin(application, !pinned));
    },
    onSnooze: (until) => {
      save(until === null ? "unsnoozed" : "snoozed", () => snooze(application, until, before));
    },
    onSettle: (settled) => {
      save(settled ? "settled" : "unsettled", () => settle(application, settled));
    },
    followUp:
      application.status === "applied"
        ? {
            day: application.followUpOn,
            due: followUpDue(application, now),
            onSet: (day) => {
              save(day === null ? "followUpOff" : "followUp", () =>
                window.applycalm.setFollowUp({ application: id, day }),
              );
            },
          }
        : undefined,
    search: searches && {
      ...searches,
      onMove: (search) => {
        save("moved", () => putInto(application, search, searches.now));
      },
    },
  };
}

function useThreadControls(
  selected: Listed | undefined,
  rows: Rows | undefined,
  fallbackNow: Date,
): Omit<ApplicationsControls, "filter"> {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { searches } = useFrameData();
  const { matchedIds, searchFailed } = useApplicationSearch(query);
  const saveJob = useSaveJob();
  const pinnedIds = useMemo(
    () => new Set((rows?.states ?? []).filter((s) => s.pinned).map((s) => s.applicationId)),
    [rows],
  );
  const nowMs = Math.max(rows?.now.getTime() ?? 0, fallbackNow.getTime());
  const snoozedIds = useMemo(() => {
    return new Set(
      (rows?.states ?? [])
        .filter((s) => s.snoozedUntil !== null && Date.parse(s.snoozedUntil) > nowMs)
        .map((s) => s.applicationId),
    );
  }, [rows, nowMs]);
  const settledIds = useMemo(() => settledIn(rows?.states ?? []), [rows]);
  const until = rows?.states.find((s) => s.applicationId === selected?.id)?.snoozedUntil ?? null;
  const threadActions =
    selected === undefined
      ? undefined
      : threadActionsOf(
          selected,
          {
            pinnedIds,
            snoozedIds,
            noCopy: whyNoCopy(t, selected),
            until,
            now: new Date(nowMs),
            saveJob,
          },
          settledIds,
          searches?.length ? { searches, now: searchOf(rows?.states, selected.id) } : undefined,
        );
  return {
    query,
    onQuery: setQuery,
    matchedIds,
    searchFailed,
    pinnedIds,
    snoozedIds,
    rests: (application) => atRest(application, settledIds),
    threadActions,
  };
}

/** The rows of the list, each with its next step, and those not read yet by their links. */
function useListed(rows: Rows | undefined, untitled: string): readonly Listed[] | undefined {
  const { workingOn, line, unread } = useFrameData();
  return useMemo(() => {
    if (rows === undefined) return undefined;
    const listed = copiesNamed(rows.rows, rows.states).map((row) => listedOf(row, untitled));
    return withSteps(byLink(listed, unread), workingOn, line);
  }, [rows, untitled, workingOn, line, unread]);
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
  const { application: selectedId } = applicationsAt(route);
  const [moves] = useState(latestMoves);
  const { loaded, again } = useApplications(selectedId, moves);
  const untitled = t("start.newApplication");
  const rows = loaded !== undefined && "rows" in loaded ? loaded : undefined;
  const { now } = useFrameData();
  const applications = useListed(rows, untitled);
  const record = rows?.record?.application.id === selectedId ? rows?.record : undefined;
  const selected = applications?.find((application) => application.id === selectedId);
  const controls = useThreadControls(selected, rows, now);
  const { filter, waits } = useSearchFilter(route, rows?.states);
  const { listFailed } = useFrameData();
  // Without the job searches a list of one of them has nothing to show either.
  const unread = (loaded !== undefined && "failed" in loaded) || (waits && listFailed === true);
  const address = useContext(PageAddressContext);
  const move = async (status: Status) => {
    const moving = selectedId;
    if (moving === undefined) return;
    const leads = moves.begin();
    const kept = await window.applycalm.moveApplication({ application: moving, status });
    if (!kept) return;
    if (status === "archived" && selected !== undefined) offerArchive(selected, address, false);
    else undos.forget(moving);
    if (leads() && atWork(status)) address.go(`#workspace/${moving}`);
  };
  return (
    <Applications
      route={route}
      applications={waits ? undefined : applications}
      readAgain={unread ? again : undefined}
      now={rows?.now ?? opened}
      selectedId={selectedId}
      kept={record && { ...keptOf(record, untitled), ...(selected && { status: selected.status }) }}
      savedCv={SAVED_CV}
      recording={RECORDING}
      controls={{ ...controls, filter }}
      onMove={(status) => {
        void move(status);
      }}
      hrefOf={hrefOf}
      state={state}
    />
  );
}
