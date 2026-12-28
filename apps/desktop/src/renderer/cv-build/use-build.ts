// The CV built with the agent as the main process keeps it, on its page, and what its buttons do.
import { useCallback, useEffect, useRef, useState } from "react";
import type { BuildState } from "../../shared/cv-build.ts";
import { latestReads } from "../latest.ts";

export type BuildRead = { readonly state: BuildState } | { readonly unread: true };

async function readBuild(): Promise<BuildRead> {
  try {
    return { state: await window.applycalm.getCvBuild() };
  } catch (error) {
    window.reportError(error);
    return { unread: true };
  }
}

export interface BuildSteps {
  /** One step at a time. It tells whether it was done, and a failure shows on the page. */
  readonly run: (work: () => Promise<unknown>) => Promise<boolean>;
  readonly busy: boolean;
  readonly failed: boolean;
}

/** Runs a press of the page, so a second one never doubles the first. */
function useSteps(): BuildSteps {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await work();
      return true;
    } catch (error) {
      window.reportError(error);
      setFailed(true);
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);
  return { run, busy, failed };
}

export function useBuild(): {
  readonly read: BuildRead | undefined;
  readonly again: () => void;
  readonly steps: BuildSteps;
} {
  const [read, setRead] = useState<BuildRead>();
  const reload = useRef<() => void>(() => undefined);
  useEffect(() => {
    const reads = latestReads(setRead);
    reload.current = () => void reads.read(readBuild);
    reload.current();
    const stop = window.applycalm.onCvBuildChanged(() => reload.current());
    // The import takes what the agent sorts and gives it back.
    const stopImport = window.applycalm.onCvImportChanged(() => reload.current());
    return () => {
      reads.stop();
      stop();
      stopImport();
    };
  }, []);
  return { read, again: useCallback(() => reload.current(), []), steps: useSteps() };
}
