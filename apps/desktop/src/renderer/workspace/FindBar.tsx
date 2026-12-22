import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { findIn, type Finder } from "./find-marks.ts";
import { FindField, useOutcome } from "./FindField.tsx";
import { onMac, popupOpen } from "../shortcuts.ts";
import { asksFind } from "./thread-find.ts";

/**
 * Whether a key press asks for find: the shortcut, pressed with no menu and no dialog open. The
 * browser pane takes the one pressed in it, for the page it shows.
 */
function asks(event: globalThis.KeyboardEvent): boolean {
  return !event.defaultPrevented && asksFind(event, onMac()) && !popupOpen();
}

/**
 * Whether an Escape closes find: one pressed in the agent's pane, or with the focus nowhere, as
 * after a click on the feed's words. An input method's Escape and one a control took do not.
 */
function closes(event: globalThis.KeyboardEvent, pane: Element | null | undefined): boolean {
  if (event.key !== "Escape" || event.defaultPrevented) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.target === document.body) return !popupOpen();
  return event.target instanceof Node && pane?.contains(event.target) === true;
}

interface FindKeys {
  readonly open: boolean;
  readonly onAsk: () => void;
  readonly onClose: () => void;
}

/**
 * T3 Code's keys for find, heard anywhere in the app's page: the shortcut opens the bar, and
 * Escape closes it from the agent's pane. A menu or a dialog draws outside that pane, so the
 * Escape that closes one of those leaves find open, and so does one an input method takes.
 */
export function useFindKeys(feed: RefObject<HTMLElement | null>, keys: FindKeys): void {
  const { open, onAsk, onClose } = keys;
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent): void => {
      if (asks(event)) {
        event.preventDefault();
        onAsk();
        return;
      }
      if (open && closes(event, feed.current?.closest("[data-part=agent]"))) onClose();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [feed, open, onAsk, onClose]);
}

interface FindBarProps {
  readonly asked: number;
  /** The feed to look through. */
  readonly feed: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

/** The feed's finder, what it found last, and what is said of it. */
function useFinder(feed: RefObject<HTMLElement | null>) {
  const finder = useRef<Finder>(undefined);
  const [outcome, keep] = useOutcome();
  useEffect(() => {
    if (feed.current === null) return undefined;
    const now = findIn(feed.current, keep);
    finder.current = now;
    return now.stop;
  }, [feed, keep]);
  return { finder, outcome };
}

/**
 * T3 Code's find bar (ThreadFindBar.tsx), over the top of the feed. A screen reader hears the
 * outcome of each search and step the person makes, and nothing when the feed's words change by
 * themselves.
 */
export function FindBar({ feed, asked, onClose }: FindBarProps) {
  const { t } = useTranslation();
  const { finder, outcome } = useFinder(feed);
  return (
    <div
      role="search"
      aria-label={t("find.label")}
      data-part="find"
      className="absolute inset-x-4 top-3 flex items-center"
    >
      <FindField
        label={t("find.label")}
        asked={asked}
        outcome={outcome}
        onQuery={(query) => finder.current?.search(query)}
        onStep={(by) => finder.current?.step(by)}
        onClose={onClose}
        fieldClass="h-10 bg-raised shadow-menu"
      />
    </div>
  );
}
