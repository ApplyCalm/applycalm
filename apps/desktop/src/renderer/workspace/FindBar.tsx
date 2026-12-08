import { ChevronDown, ChevronUp, X } from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, IconButton } from "@applycalm/ui";
import { findIn, type Finder, type Found } from "./find-marks.ts";
import { asksFind } from "./thread-find.ts";

const NONE: Found = { at: 0, of: 0, asked: false };
// The longest phrase the field takes, as T3 Code's.
const LONGEST = 200;

// A menu or a dialog has the keys while it is open, so the shortcut waits until it closes.
const POPUP = "[role=menu], [role=listbox], [role=dialog], [role=alertdialog]";

/** Whether a key press asks for find: the shortcut, pressed outside a menu and a dialog. */
function asks(event: globalThis.KeyboardEvent): boolean {
  if (!asksFind(event, navigator.platform.startsWith("Mac"))) return false;
  return !(event.target instanceof Element && event.target.closest(POPUP) !== null);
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
      if (!open || event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const pane = feed.current?.closest("[data-part=agent]");
      if (event.target instanceof Node && pane?.contains(event.target) === true) onClose();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [feed, open, onAsk, onClose]);
}

interface FindBarProps {
  /** The feed to look through. */
  readonly feed: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

/** The field has the focus from the bar's start, and each press of the shortcut selects its phrase. */
function useAsked(field: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const take = (): void => {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    };
    take();
    const press = (event: globalThis.KeyboardEvent): void => {
      if (asks(event)) take();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [field]);
}

/** The feed's finder, what it found last, and what it found when the person last asked. */
function useFinder(feed: RefObject<HTMLElement | null>) {
  const finder = useRef<Finder>(undefined);
  const [found, setFound] = useState(NONE);
  const [said, setSaid] = useState(NONE);
  useEffect(() => {
    if (feed.current === null) return undefined;
    const now = findIn(feed.current, (next) => {
      setFound(next);
      if (next.asked) setSaid(next);
    });
    finder.current = now;
    return now.stop;
  }, [feed]);
  return { finder, found, said };
}

interface StepsProps {
  /** Whether the field holds a phrase. */
  readonly has: boolean;
  readonly found: Found;
  readonly said: Found;
  readonly onStep: (by: 1 | -1) => void;
  readonly onClose: () => void;
}

/** The match in hand of how many, a step each way and Close, over the end of the field. */
function Steps({ has, found, said, onStep, onClose }: StepsProps) {
  const { t } = useTranslation();
  const heard = said.of === 0 ? t("find.saidNone") : t("find.said", { at: said.at, of: said.of });
  return (
    <div className="absolute end-1 flex items-center gap-1">
      <span aria-live="polite" className="sr-only">
        {has ? heard : ""}
      </span>
      <bdi
        aria-hidden="true"
        data-part="find-count"
        className={`min-w-10 shrink-0 text-center text-small tabular-nums ${has && found.of === 0 ? "text-danger" : "text-ink-muted"}`}
      >
        {has ? t("find.count", { at: found.at, of: found.of }) : ""}
      </bdi>
      <IconButton
        icon={ChevronUp}
        name={t("find.previous")}
        disabled={found.of === 0}
        onClick={() => onStep(-1)}
      />
      <IconButton
        icon={ChevronDown}
        name={t("find.next")}
        disabled={found.of === 0}
        onClick={() => onStep(1)}
      />
      <IconButton icon={X} name={t("find.close")} onClick={onClose} />
    </div>
  );
}

/**
 * T3 Code's find bar (ThreadFindBar.tsx), over the top of the feed: a field, the match in hand
 * of how many, a step each way and Close. A screen reader hears the outcome of each search and
 * step the person makes, and nothing when the feed's words change by themselves.
 */
export function FindBar({ feed, onClose }: FindBarProps) {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const { finder, found, said } = useFinder(feed);
  useAsked(field);
  // Enter goes to the next match and with Shift to the one before. An input method keeps its own.
  const step = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    finder.current?.step(event.shiftKey ? -1 : 1);
  };
  return (
    <div
      role="search"
      aria-label={t("find.label")}
      data-part="find"
      className="absolute inset-x-4 top-3 flex items-center"
    >
      {/* The phrase takes its direction from its own words, and the room kept for the count and
          the buttons stays at the page's end. */}
      <input
        ref={field}
        type="text"
        role="searchbox"
        aria-label={t("find.label")}
        placeholder={t("find.label")}
        maxLength={LONGEST}
        spellCheck={false}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          finder.current?.search(event.currentTarget.value);
        }}
        onKeyDown={step}
        className={`h-10 w-full rounded-control border border-line-strong bg-raised ps-3 pe-48 text-body shadow-menu [unicode-bidi:plaintext] placeholder:text-ink-muted ${FOCUS}`}
      />
      <Steps
        has={query.trim() !== ""}
        found={found}
        said={said}
        onStep={(by) => finder.current?.step(by)}
        onClose={onClose}
      />
    </div>
  );
}
