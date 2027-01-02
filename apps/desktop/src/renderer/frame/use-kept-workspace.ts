// The damaged workspace that ApplyCalm keeps beside the one in use, for the notice about it and its row
// in Your data (ARCHITECTURE §9).
import { useEffect, useState } from "react";
import type { KeptWorkspace } from "../../shared/backup.ts";
import type { FrameData } from "./frame-data.ts";

/** Only a start moves a workspace aside, so it is read once. */
export function useKeptWorkspace(): FrameData["keptWorkspace"] {
  const [kept, setKept] = useState<KeptWorkspace | undefined>(undefined);
  useEffect(() => {
    void window.applycalm.getKeptWorkspace().then(setKept, window.reportError);
  }, []);
  if (kept === undefined) return undefined;
  return {
    ...kept,
    show: () => void window.applycalm.showKeptWorkspace(),
    // Where this could not be kept, the next start shows the notice again.
    dismiss: () => {
      setKept({ ...kept, seen: true });
      void window.applycalm.putKeptWorkspaceAway();
    },
  };
}
