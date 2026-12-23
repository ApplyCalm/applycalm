import { useCopiedId } from "./copied-id.ts";
import { useUndoSaid } from "./use-undo.ts";

/**
 * Tells a screen reader what can be undone, and that an ID was copied. It outlives each page, since a live region that is
 * drawn with its words already in it is not read.
 */
export function UndoVoice() {
  const undo = useUndoSaid();
  const copied = useCopiedId();
  return (
    <span data-part="undo-said" aria-live="polite" className="sr-only">
      {copied?.text ?? undo}
    </span>
  );
}
