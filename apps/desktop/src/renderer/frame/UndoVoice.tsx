import { useUndoSaid } from "./use-undo.ts";

/**
 * Tells a screen reader what can be undone. It outlives each page, since a live region that is
 * drawn with its words already in it is not read.
 */
export function UndoVoice() {
  return (
    <span data-part="undo-said" aria-live="polite" className="sr-only">
      {useUndoSaid()}
    </span>
  );
}
