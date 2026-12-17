import { Combobox } from "@base-ui/react/combobox";
import { Search } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "./Icon.tsx";
import { inputDirection } from "./input-direction.ts";

/** The words of the search box, and those shown when nothing matches it. */
export interface PickerWords {
  readonly search: string;
  readonly none: string;
}

/** Whether a key types a letter into the search, rather than moving or choosing. */
export function typesLetter(
  key: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
): boolean {
  if (key.ctrlKey || key.metaKey || key.altKey) return false;
  return key.key.length === 1 && key.key !== " ";
}

const nothing = (): void => undefined;

/**
 * Adds the page's letters to `typed` until the returned function is called. Base UI gives the
 * search box the keys a frame after the list draws, and until then the page behind is inert and
 * the keys sit on the body. A part of the list that took the focus first, as a clicked item,
 * keeps its letters.
 */
function catchLetters(typed: { current: string }): () => void {
  const onKey = (event: globalThis.KeyboardEvent) => {
    if (!typesLetter(event) || event.isComposing) return;
    const at = event.target;
    if (at instanceof Element && at !== document.body && at.closest("[inert]") === null) return;
    event.preventDefault();
    event.stopPropagation();
    typed.current += event.key;
  };
  document.addEventListener("keydown", onKey, true);
  return () => document.removeEventListener("keydown", onKey, true);
}

/**
 * Types `letters` at the end of `field` as keys would. Base UI lights the first choice a search
 * finds only for an input that names its kind, and React reads it through the input's setter.
 */
function typeInto(field: HTMLInputElement, letters: string): void {
  if (!Reflect.set(HTMLInputElement.prototype, "value", field.value + letters, field))
    throw new Error("The search box took no letters");
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText", data: letters }),
  );
}

interface SearchBoxProps {
  readonly query: string;
  readonly words: PickerWords;
  /** Hands over, once, the letters typed on the closed button, as the box gets the keys. */
  readonly takeTyped: () => string;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** The search box at the top of the popup, as T3 Code's pickers have it. */
export function SearchBox({ words, query, takeTyped, inputRef, onKeyDown }: SearchBoxProps) {
  return (
    <label className="relative mb-1 flex cursor-text items-center px-2">
      <Icon icon={Search} className="pointer-events-none absolute start-2 text-ink-muted" />
      {/* Typed words may run against the page's direction, so both ends keep the icon's room.
          Empty, the box runs the page's way, so its placeholder starts beside the icon. */}
      <Combobox.Input
        ref={inputRef}
        onFocus={(event) => {
          const letters = takeTyped();
          if (letters !== "") typeInto(event.currentTarget, letters);
        }}
        onKeyDown={onKeyDown}
        dir={inputDirection(query)}
        aria-label={words.search}
        placeholder={words.search}
        className="h-9 w-full border-b border-line-strong bg-transparent px-6 text-body outline-none placeholder:text-ink-muted focus:border-accent"
      />
    </label>
  );
}

/**
 * Whether the list is open, what its search holds, and the letters typed on the closed button
 * that the search box has yet to take. The search empties as the list closes.
 */
export function useSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const typed = useRef("");
  const stop = useRef(nothing);
  useEffect(() => () => stop.current(), []);
  const catchTyped = useCallback(() => {
    stop.current();
    stop.current = catchLetters(typed);
    return () => stop.current();
  }, []);
  return {
    open,
    query,
    setQuery,
    takeTyped: () => {
      stop.current();
      const letters = typed.current;
      typed.current = "";
      return letters;
    },
    setOpen: (next: boolean) => {
      setOpen(next);
      if (next) return;
      stop.current();
      typed.current = "";
      setQuery("");
    },
    /** Opens the list with `letter`, and the letters typed after it, as its search. */
    openWith: (letter: string) => {
      typed.current += letter;
      catchTyped();
      setOpen(true);
    },
    /** Keeps `letter` for the search of a list its caller opens later, as once a picture is ready. */
    keepTyped: (letter: string) => {
      typed.current += letter;
    },
    /** Adds the page's letters to the search as the list draws, until its box takes them. */
    catchTyped,
  };
}
