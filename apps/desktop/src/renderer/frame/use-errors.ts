// The notice of the errors nothing caught in the main process, above every pane (ARCHITECTURE §9).
import { useEffect, useState } from "react";
import type { ErrorsSeen } from "../../shared/errors.ts";
import { latestReads } from "../latest.ts";
import type { FrameData } from "./frame-data.ts";

/**
 * The errors as the main process last told them, read again at each new one. A failed call rises
 * to the developer console, as the person's name does.
 */
export function useErrors(): FrameData["errors"] {
  const [seen, setSeen] = useState<ErrorsSeen | undefined>(undefined);
  const [reads] = useState(() => latestReads(setSeen));
  useEffect(() => {
    const reload = () => void reads.read(() => window.applycalm.getErrors());
    reload();
    const stop = window.applycalm.onErrorsChanged(reload);
    return () => {
      reads.stop();
      stop();
    };
  }, [reads]);
  if (seen === undefined) return undefined;
  return {
    seen,
    showFile: () => void window.applycalm.showErrorLog(),
    // A new error told during the Dismiss is read after it, so its notice stays.
    dismiss: () =>
      void reads.read(async () => {
        await window.applycalm.dismissErrors();
        return undefined;
      }),
  };
}
