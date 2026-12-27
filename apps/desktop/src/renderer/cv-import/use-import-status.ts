// Whether a CV import goes on or waits, for a sign outside its page (ARCHITECTURE §7, step 1).
import { useEffect, useState } from "react";
import type { ImportStatus } from "../../shared/import-state.ts";
import { latestReads } from "../latest.ts";

/** "reading" while the AI reads the files, "waits" while something waits for the person, or null. */
export function useImportStatus(): ImportStatus {
  const [status, setStatus] = useState<ImportStatus>(null);
  useEffect(() => {
    const reads = latestReads(setStatus);
    const reload = () => void reads.read(() => window.applycalm.getCvImportStatus());
    reload();
    const stop = window.applycalm.onCvImportChanged(reload);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  return status;
}
