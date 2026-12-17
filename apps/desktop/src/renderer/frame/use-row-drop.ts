// Files dropped on an application's row in Working on open that application with them in its
// message box, as a drop on a thread's row does in T3 Code (`handleThreadFileDrop` in Sidebar.tsx).
// Keep folder entries until that application's box can open its local file list.
import { type DragEvent, useCallback, useEffect, useState } from "react";
import { droppedFiles, holdDropped } from "../workspace/dropped-pictures.ts";
import { dropHandlers } from "../workspace/picture-drop.ts";

const withinRow = (event: DragEvent<HTMLAnchorElement>): boolean =>
  event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);

/** The row the files are held over, and each row's drag handlers. */
export function useRowDrop(base: string) {
  const [over, setOver] = useState<string | undefined>(undefined);
  // Escape ends a drag with no dragleave, so the mark comes off on the window's dragend.
  useEffect(() => {
    if (over === undefined) return undefined;
    const ended = () => setOver(undefined);
    window.addEventListener("dragend", ended);
    return () => window.removeEventListener("dragend", ended);
  }, [over]);
  const on = useCallback(
    (id: string) =>
      dropHandlers<DragEvent<HTMLAnchorElement>>({
        within: withinRow,
        mark: (marked) => setOver((now) => (marked ? id : now === id ? undefined : now)),
        take: (event) => {
          if (holdDropped(id, droppedFiles(event.dataTransfer)))
            location.hash = `${base}workspace/${id}`;
        },
      }),
    [base],
  );
  return { over, on };
}
