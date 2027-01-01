// The notice about a damaged workspace that ApplyCalm keeps beside the one in use (ARCHITECTURE §9).
import { useEffect, useState } from "react";
import type { FrameData } from "./frame-data.ts";

/** The damaged workspace's folder, which only a start moves, so it is read once. */
export function useKeptWorkspace(): FrameData["keptWorkspace"] {
  const [folder, setFolder] = useState<string | undefined>(undefined);
  useEffect(() => {
    void window.applycalm.getKeptWorkspace().then(setFolder);
  }, []);
  if (folder === undefined) return undefined;
  return {
    folder,
    show: () => void window.applycalm.showKeptWorkspace(),
    // Where this could not be kept, the next start shows the notice again.
    dismiss: () => {
      setFolder(undefined);
      void window.applycalm.putKeptWorkspaceAway();
    },
  };
}
