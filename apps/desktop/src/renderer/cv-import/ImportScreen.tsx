import { useContext, useEffect, useRef, useState } from "react";
import { defaultAgent } from "../../shared/fallback.ts";
import type { CvFileRow } from "../../shared/import.ts";
import type { FindResult, ImportSave } from "../../shared/import-review.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { ImportPage, type ImportPageProps } from "./ImportPage.tsx";
import { droppedFile, filesOf, viewOf } from "./live.ts";
import { afterPick, forProvider, type ImportActions, type ImportView } from "./view.ts";

/**
 * Where the import is: files being added, the agent's run, a step the run's answer brought it to,
 * or a step that failed in the app itself.
 */
type Phase =
  | { readonly kind: "files" }
  | { readonly kind: "running" }
  | {
      readonly kind: "shown";
      readonly view: ImportView;
      readonly account: string | undefined;
      /** The agent that ran, and the usual one as its answer came. */
      readonly ran: Agent;
      readonly since: Agent;
    }
  | { readonly kind: "failed" };

// The IPC call takes at most this many dropped files at once (DroppedFilesSchema).
const DROP_BATCH = 50;

function viewFor(rows: readonly CvFileRow[], phase: Phase): ImportView {
  if (phase.kind === "running") return { step: "reading", files: filesOf(rows, true) };
  if (phase.kind === "shown") return phase.view;
  const files = filesOf(rows, false);
  if (phase.kind === "failed") return { step: "failed", files };
  return files.length === 0 ? { step: "choose" } : { step: "ready", files };
}

/** Each batch of dropped files in turn, read in the page and sent to the main process. */
async function addDropped(files: readonly File[]): Promise<readonly CvFileRow[] | undefined> {
  let rows: readonly CvFileRow[] | undefined;
  for (let at = 0; at < files.length; at += DROP_BATCH) {
    const batch = await Promise.all(files.slice(at, at + DROP_BATCH).map(droppedFile));
    rows = await window.applycalm.addCvFiles(batch);
  }
  return rows;
}

/** The review after Save failed, with what the person changed in it, so they can press it again. */
const unsaved = (now: Phase): Phase =>
  now.kind === "shown" && now.view.step === "review"
    ? { ...now, view: { ...now.view, saveFailed: true } }
    : now;

/** Runs one step at a time, and turns a step that fails into the failure notice, or runs `failed`. */
function useAttempt(fail: () => void) {
  // A second press while a step still runs would run it twice.
  const busy = useRef(false);
  return (work: () => Promise<void>, failed = fail): void => {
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

/**
 * Starts a new import on each visit, setting aside the files and the run of any before it, and
 * answers whether the page is still open. `setPhase` is React's own setter, so the visit starts once.
 */
function useVisit(setPhase: (phase: Phase) => void): { readonly current: boolean } {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    window.applycalm.startCvImport().catch((error: unknown) => {
      console.error(error);
      if (open.current) setPhase({ kind: "failed" });
    });
    return () => {
      open.current = false;
    };
  }, [setPhase]);
  return open;
}

interface ImportScreenProps extends Pick<ImportPageProps, "route" | "state" | "around"> {
  /** Where the person goes once the entries are saved. Left out, to My profile. */
  readonly onSaved?: () => void;
}

async function saves(input: ImportSave): Promise<void> {
  const result = await window.applycalm.saveCvImport(input);
  if (result.kind !== "saved") throw new Error(`The import's Save was ${result.kind}`);
}

/**
 * The step the page is at, and the usual agent. `show` shows the answer of a run that began with the
 * agent of its moment, which Settings can have changed while it read.
 */
function usePhase(settings: Settings) {
  const [phase, setPhase] = useState<Phase>({ kind: "files" });
  const { codexAccount, openCode, piModel, cliModel } = settings;
  const usual = defaultAgent(settings);
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  }, [settings]);
  if (phase.kind === "shown") {
    const direct = piModel ?? openCode?.model ?? cliModel;
    const asked = forProvider(phase.view, direct, phase.account, codexAccount);
    const view = afterPick(asked, phase.since, usual);
    if (view !== phase.view) setPhase({ ...phase, view });
  }
  const show = (view: ImportView, now?: Agent) => {
    const since = now ?? defaultAgent(latest.current);
    setPhase({ kind: "shown", account: codexAccount, ran: usual, since, view });
  };
  return { phase, setPhase, show, usual };
}

/** Reads the CVs with `to`. A page that named another agent than the usual one shows that one. */
async function findWith(to: Agent, { saveWith }: ImportPageProps["state"]): Promise<FindResult> {
  const result = await window.applycalm.findCvEntries(to);
  if (result.kind === "agentChanged")
    await saveWith(async () => (await window.applycalm.getSettings()).settings);
  return result;
}

/** The import on the main process's files: what its page shows and what its buttons do. */
function useImport({ route, state, onSaved }: ImportScreenProps): {
  readonly view: ImportPageProps["view"];
  readonly actions: ImportActions;
  readonly ran: Agent | undefined;
} {
  const address = useContext(PageAddressContext);
  const [rows, setRows] = useState<readonly CvFileRow[]>([]);
  const { phase, setPhase, show, usual } = usePhase(state.settings);
  const open = useVisit(setPhase);
  const attempt = useAttempt(() => {
    if (open.current) setPhase({ kind: "failed" });
  });

  const filesChanged = (next: readonly CvFileRow[] | undefined) => {
    if (next !== undefined) setRows(next);
    setPhase({ kind: "files" });
  };

  // A Stop pressed as the run's answer came still wins (owner, 2026-12-07).
  const stopped = useRef(false);
  const answered = (result: FindResult) => {
    const now = result.kind === "agentChanged" ? result.now : undefined;
    show(viewOf(result, filesOf(rows, false), stopped.current), now);
  };

  const run = (find: () => Promise<FindResult>) =>
    attempt(async () => {
      stopped.current = false;
      setPhase({ kind: "running" });
      answered(await find());
    });

  const saved = async (input: ImportSave) => {
    await saves(input);
    // A Save that ends after the person left the page takes them nowhere.
    if (!open.current || address.current() !== `#${route}`) return;
    if (onSaved === undefined) address.go("#profile");
    else onSaved();
  };

  const keeps = () => setPhase(unsaved);
  const actions: ImportActions = {
    choose: () => attempt(async () => filesChanged(await window.applycalm.chooseCvFiles())),
    drop: (files) => {
      if (files.length > 0) attempt(async () => filesChanged(await addDropped(files)));
    },
    remove: (id) => attempt(async () => filesChanged(await window.applycalm.removeCvFile(id))),
    find: () => run(() => findWith(usual, state)),
    confirmProvider: () => run(() => window.applycalm.confirmCodexProvider()),
    // The run holds the step, so Stop goes past it. The run then answers that it was cancelled.
    stop: () => {
      stopped.current = true;
      window.applycalm.stopCvImport().catch((error: unknown) => {
        console.error(error);
        if (open.current) setPhase({ kind: "failed" });
      });
    },
    save: (input) => attempt(() => saved(input), keeps),
  };

  return {
    view: viewFor(rows, phase),
    actions,
    ran: phase.kind === "shown" ? phase.ran : undefined,
  };
}

/** CV import on the main process's files, run and save (ARCHITECTURE §7, step 1). */
export function ImportScreen(props: ImportScreenProps) {
  const { route, state, around } = props;
  return <ImportPage {...useImport(props)} {...{ route, state, around }} />;
}
