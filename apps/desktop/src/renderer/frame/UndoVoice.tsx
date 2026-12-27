import { useTranslation } from "react-i18next";
import { useCopiedId } from "./copied-id.ts";
import { useSavedSaid } from "./saved-said.ts";
import { useUndoSaid } from "./use-undo.ts";

/**
 * Tells a screen reader what can be undone, that an ID was copied, and that a change was saved after
 * all. It outlives each page, since a live region that is drawn with its words already in it is not
 * read.
 */
export function UndoVoice() {
  const { t } = useTranslation();
  const undo = useUndoSaid();
  const copied = useCopiedId();
  const saved = useSavedSaid() ? t("notSaved.savedNow") : "";
  return (
    <span data-part="undo-said" aria-live="polite" className="sr-only">
      {copied?.text ?? (undo || saved)}
    </span>
  );
}
