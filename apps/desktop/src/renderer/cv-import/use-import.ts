// The import the main process keeps, on its page: read as the page opens and each time it moves
// on, with what the buttons do to it (ARCHITECTURE §7, step 1).
import { useCallback, useEffect, useRef, useState } from "react";
import { defaultAgent } from "../../shared/fallback.ts";
import type { ImportSave } from "@applycalm/core/import-review";
import type { Saved } from "../../shared/import-review.ts";
import type { ImportFor, ImportState } from "../../shared/import-state.ts";
import type { Agent } from "../../shared/job.ts";
import { latestReads } from "../latest.ts";
import { type SettingsState, showsAnew } from "../use-settings.ts";
import { takeAskForFiles } from "./ask-files.ts";
import { droppedFile } from "./live.ts";
import { type Failed, type Read, savedHere, shownView, stillFailed } from "./shown-view.ts";
import type { ImportActions, ImportView } from "./view.ts";

// The IPC call takes at most this many dropped files at once (DroppedFilesSchema).
const DROP_BATCH = 50;

/** Each batch of dropped files in turn, read in the page and sent to the main process. */
async function addDropped(to: number, files: readonly File[]): Promise<void> {
  for (let at = 0; at < files.length; at += DROP_BATCH) {
    const batch = await Promise.all(files.slice(at, at + DROP_BATCH).map(droppedFile));
    await window.applycalm.addCvFiles(to, batch);
  }
}

/** Runs one step at a time, and hands a step that fails to `failed`. */
function useAttempt() {
  // A second press while a step still runs would run it twice.
  const busy = useRef(false);
  return (work: () => Promise<unknown>, failed: () => void): void => {
    if (busy.current) return;
    busy.current = true;
    work()
      .catch((error: unknown) => {
        // The page says the step failed and nothing was saved. The cause goes to the console.
        console.error(error);
        failed();
      })
      .finally(() => {
        busy.current = false;
      });
  };
}

/** Runs each drop after the one before it, as a drop has no button that could wait. */
function useQueue() {
  const last = useRef(Promise.resolve());
  return (work: () => Promise<unknown>, failed: () => void): void => {
    last.current = last.current.then(work).then(
      () => undefined,
      (error: unknown) => {
        // The page says the step failed. The cause goes to the console.
        console.error(error);
        failed();
      },
    );
  };
}

async function readImport(from: ImportFor): Promise<Read> {
  try {
    return { state: await window.applycalm.openCvImport(from) };
  } catch (error) {
    // The page says the import could not be read. The cause goes to the console.
    console.error(error);
    return { unread: true };
  }
}

/** The import as the main process has it, or undefined until it is read, and a way to read it. */
function useKept(from: ImportFor): readonly [Read | undefined, () => void] {
  const [kept, setKept] = useState<Read>();
  const reload = useRef<() => void>(() => undefined);
  useEffect(() => {
    const reads = latestReads(setKept);
    reload.current = () => {
      void reads.read(() => readImport(from));
    };
    reload.current();
    const stop = window.applycalm.onCvImportChanged(() => reload.current());
    return () => {
      reads.stop();
      stop();
    };
  }, [from]);
  return [kept, useCallback(() => reload.current(), [])];
}

/** Runs `work` with `at` set for as long as it takes. */
async function during(at: (under: boolean) => void, work: () => Promise<unknown>): Promise<void> {
  at(true);
  try {
    await work();
  } finally {
    at(false);
  }
}

/** Hands the page that is open as a Save ends to `saved`, once, whichever page pressed Save. */
function useSaved(state: ImportState | undefined, saved: (result: Saved) => void): void {
  const seen = useRef<number>(undefined);
  const told = useRef<number>(undefined);
  useEffect(() => {
    if (state === undefined) return;
    if (state.phase.kind === "review") seen.current = state.phase.id;
    const ended = savedHere(state, seen.current);
    if (ended === undefined || ended.review === told.current) return;
    told.current = ended.review;
    saved(ended.result);
  }, [state, saved]);
}

async function saveReview(input: ImportSave): Promise<void> {
  const result = await window.applycalm.saveCvImport(input);
  if (result.kind !== "saved") throw new Error(`The import's Save was ${result.kind}`);
}

/** Reads the CVs with `to`. A page that named another agent than the usual one shows that one. */
async function findWith(to: Agent, state: SettingsState): Promise<void> {
  const result = await window.applycalm.findCvEntries(to);
  if (result.kind === "agentChanged") await showsAnew(state);
}

/** The steps the page has under way or that failed on their way, and how each kind of step runs. */
function useSteps() {
  const [failed, setFailed] = useState<Failed>();
  /** How many drops are still to be read, the one at work among them. */
  const [drops, setDrops] = useState(0);
  // A run that fails at once still shows that it ran, whenever the main process's word comes.
  const [finding, setFinding] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [saving, setSaving] = useState(false);
  const stepFailed = () => setFailed("step");
  // Files on their way never swallow a press of Read my CVs, nor a run a new file.
  const [attempt, attemptFiles, queue] = [useAttempt(), useAttempt(), useQueue()];
  /** What the last step came to goes as the next one starts, unless the page still hides it. */
  const begin = () => {
    setFailed((now) => stillFailed(now, drops));
    setStopped(false);
  };
  return {
    underWay: { failed, adding: drops > 0, finding, stopped, saving },
    begin,
    run: (find: () => Promise<unknown>) => {
      begin();
      attempt(() => during(setFinding, find), stepFailed);
    },
    choose: (work: () => Promise<unknown>) => {
      begin();
      attemptFiles(work, stepFailed);
    },
    drop: (work: () => Promise<unknown>) => {
      begin();
      setDrops((many) => many + 1);
      queue(() => work().finally(() => setDrops((many) => many - 1)), stepFailed);
    },
    /** Goes past a step at work, as Stop does past the run it ends. */
    tell: (work: Promise<unknown>) => {
      work.catch((error: unknown) => {
        console.error(error);
        stepFailed();
      });
    },
    stop: () => setStopped(true),
    save: (work: () => Promise<unknown>, id: number | undefined) =>
      attempt(
        () => during(setSaving, work),
        () => setFailed(id === undefined ? "step" : { save: id }),
      ),
  };
}

interface ImportOf {
  /** What the CV is for, the same object as long as it is for the same. */
  readonly from: ImportFor;
  readonly state: SettingsState;
  /** Hears where a Save led that ended with the page open. */
  readonly saved: (result: Saved) => void;
}

/** What the page shows of the import, and what its buttons do. */
export function useImport({ from, state: settings, saved }: ImportOf): {
  readonly view: ImportView | undefined;
  readonly late: readonly string[] | undefined;
  readonly actions: ImportActions;
} {
  const steps = useSteps();
  const { begin, tell } = steps;
  const [kept, readAgain] = useKept(from);
  const state = kept !== undefined && "state" in kept ? kept.state : undefined;
  useSaved(state, saved);
  const review = state?.phase.kind === "review" ? state.phase.id : undefined;
  const { choose } = steps;
  // Taken as the page opens, so a page that closes before its import is read leaves no window due.
  const asked = useRef(false);
  useEffect(() => {
    if (takeAskForFiles()) asked.current = true;
  }, []);
  useEffect(() => {
    if (kept === undefined || !asked.current) return;
    asked.current = false;
    // An import that could not be read shows no files, so no window opens over it.
    if ("state" in kept) choose(() => window.applycalm.chooseCvFiles());
  }, [kept, choose]);

  const actions: ImportActions = {
    choose: () => steps.choose(() => window.applycalm.chooseCvFiles()),
    drop: (files) => {
      if (state !== undefined && files.length > 0) steps.drop(() => addDropped(state.id, files));
    },
    remove: (id) => {
      begin();
      tell(window.applycalm.removeCvFile(id));
    },
    find: () => steps.run(() => findWith(defaultAgent(settings.settings), settings)),
    confirmProvider: () => steps.run(() => window.applycalm.confirmCodexProvider()),
    stop: () => {
      steps.stop();
      tell(window.applycalm.stopCvImport());
    },
    save: (input) => steps.save(() => saveReview(input), review),
    change: (field, value) => {
      if (review !== undefined) tell(window.applycalm.keepCvImportField({ review, field, value }));
    },
    startOver: () => {
      begin();
      tell(window.applycalm.startCvImport("review"));
    },
    removeAll: () => {
      begin();
      tell(window.applycalm.startCvImport("files"));
    },
    readAgain,
  };
  return { view: shownView(kept, steps.underWay), late: state?.late, actions };
}
