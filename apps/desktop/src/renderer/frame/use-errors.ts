// The notice of the errors nothing caught in the main process, above every pane (ARCHITECTURE §9).
import { useEffect, useState } from "react";
import type { ErrorsSeen } from "../../shared/errors.ts";
import { latestReads } from "../latest.ts";
import type { FrameData } from "./frame-data.ts";

/**
 * The errors as the main process last told them, read again each time it tells of a change: a new
 * error, or the person's Dismiss. A failed call rises to the developer console.
 */
export function useErrors(): FrameData["errors"] {
  const [seen, setSeen] = useState<ErrorsSeen | undefined>(undefined);
  useEffect(() => {
    const reads = latestReads(setSeen);
    const reload = () => void reads.read(() => window.applycalm.getErrors());
    reload();
    const stop = window.applycalm.onErrorsChanged(reload);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  if (seen === undefined) return undefined;
  return {
    seen,
    showFile: () => void window.applycalm.showErrorLog(),
    dismiss: () => void window.applycalm.dismissErrors(),
  };
}
