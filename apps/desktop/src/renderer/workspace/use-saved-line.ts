import { useTranslation } from "react-i18next";
import { chordLabel, onMac, STASH } from "../shortcuts.ts";
import type { BoxDraft } from "./box-draft.ts";
import { useKept } from "./kept.ts";
import { putBlock } from "./stash.ts";
import { stashes } from "./stash-box.ts";

/** For some seconds after a draft is saved, how to get it back while the box is empty. */
export function useSavedLine(draftKey: string, box: BoxDraft): string | undefined {
  const { t } = useTranslation();
  const [{ said, held }] = useKept(stashes, draftKey);
  if (said !== "kept" || putBlock(box, false) !== "empty") return undefined;
  const words = { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") };
  const shortcut = chordLabel(STASH, onMac(), words);
  return held.length === 1
    ? t("composer.stash.savedOne", { shortcut })
    : t("composer.stash.savedMany", { shortcut });
}
