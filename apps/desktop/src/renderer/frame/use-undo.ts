// The sidebar's notice of a change that can be undone, and its key, by the rules of T3 Code's
// registerThreadUndoCommands (AppSidebarLayout.tsx).
import type { TFunction } from "i18next";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { chordLabel, onMac, popupOpen, pressedChord, UNDO } from "../shortcuts.ts";
import { useSaveJob } from "./job-changes.tsx";
import { type UndoKind, type UndoNotice, undos } from "./undo.ts";

const useNotice = (): UndoNotice | undefined => useSyncExternalStore(undos.watch, undos.notice);

function saidOf(t: TFunction, notice: UndoNotice, locale: ReturnType<typeof useLocale>): string {
  const one: Record<UndoKind, string> = {
    archived: t("undo.archived"),
    settled: t("undo.settled"),
    snoozed: t("undo.snoozed"),
    unpinned: t("undo.unpinned"),
    moved: t("undo.moved"),
  };
  const what = one[notice.kind];
  return notice.count === 1
    ? t("undo.one", { what })
    : t("undo.many", { what, number: count(notice.count, locale) });
}

const keysOf = (t: TFunction): string =>
  t("undo.keys", {
    shortcut: chordLabel(UNDO, onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") }),
  });

/** What a screen reader hears of the notice and of an undo that worked. */
export function useUndoSaid(): string {
  const { t } = useTranslation();
  const locale = useLocale();
  const notice = useNotice();
  const undone = useSyncExternalStore(undos.watch, undos.undone);
  if (notice !== undefined) return `${saidOf(t, notice, locale)} ${keysOf(t)}`;
  return undone ? t("undo.done") : "";
}

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock"]);

/** Whether `target` takes words, whose own undo the key is then. */
const takesWords = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea"));

const noticeSeen = (): boolean =>
  [...document.querySelectorAll("[data-part=undo]")].some(
    (part) => part.checkVisibility() && part.closest("[inert]") === null,
  );

// The page of a change can close before the key is let go, so this outlives each frame.
let held: string | undefined;

function take(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

function useUndoKey(undo: () => boolean): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    // A held key's repeats must not reach the message box's own undo.
    if (event.repeat) {
      if (event.code === held) take(event);
      return;
    }
    if (MODIFIERS.has(event.key)) return;
    held = undefined;
    if (event.isComposing || !pressedChord(event, onMac(), UNDO)) {
      undos.release();
      return;
    }
    const taken = takesWords(event.target) && !(undos.claims() && noticeSeen());
    if (taken || popupOpen() || !undo()) return;
    held = event.code;
    take(event);
  });
  useEffect(() => {
    addEventListener("keydown", press, true);
    // A paste from a menu, dictation and a drop change the words with no key.
    addEventListener("input", undos.release, true);
    return () => {
      removeEventListener("keydown", press, true);
      removeEventListener("input", undos.release, true);
    };
  }, []);
}

/** The notice the sidebar draws while a change can be undone, whose key works on every page. */
export function useUndo() {
  const { t } = useTranslation();
  const locale = useLocale();
  const notice = useNotice();
  const save = useSaveJob();
  const undo = (): boolean => {
    const changes = undos.take();
    for (const { application: id, role, undo: back } of changes)
      void save({ id, role }, "undone", async () => {
        const undone = await back();
        if (undone !== false) undos.worked();
        return undone;
      });
    return changes.length > 0;
  };
  useUndoKey(undo);
  if (notice === undefined) return undefined;
  return { text: saidOf(t, notice, locale), action: keysOf(t), onUndo: undo };
}
