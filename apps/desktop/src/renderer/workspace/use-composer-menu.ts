// The state of a menu a word of the message box opens, whose keys and focus stay with the field. The
// "/" menu and the "@" menu share it.
import {
  type ChangeEvent,
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { highlighted, menuKey, type Slash, slashInside } from "./slash-commands.ts";
import { mentionAt, typedSign } from "./model-mention.ts";

export type MenuField = ReturnType<typeof useMenuField>;

/** Where the field's caret is, whether the field has the keys, and which `@` or `/` the person typed. */
export function useMenuField(text: string) {
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState<number>();
  const mention = mentionAt(text, caret);
  const slash = slashInside(text, caret);
  // Once the person has left the word, coming back to it opens nothing.
  if (typed !== undefined && (mention ?? slash)?.start !== typed) setTyped(undefined);
  const onSelect = ({ currentTarget }: SyntheticEvent<HTMLTextAreaElement>) =>
    setCaret(currentTarget.selectionStart);
  return {
    caret,
    setCaret,
    focused,
    mention: mention?.start === typed ? mention : undefined,
    /** The command being written after other words. */
    slash: slash?.start === typed ? slash : undefined,
    onChange: ({ target, nativeEvent }: ChangeEvent<HTMLTextAreaElement>) => {
      setCaret(target.selectionStart);
      const how = nativeEvent instanceof InputEvent ? nativeEvent.inputType : "";
      setTyped((was) => typedSign(target.value, target.selectionStart, how) ?? was);
    },
    events: { onSelect, onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
  };
}

/**
 * Puts the caret of `field` where a pick left it. A field whose words the page changes gets the caret
 * at its end.
 */
export function useCaretBack(field: RefObject<HTMLTextAreaElement | null>) {
  const caret = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (caret.current === undefined) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = undefined;
  });
  return (to: number) => {
    caret.current = to;
  };
}

interface MenuOf<O> {
  /** The id of the list, which the field names to a screen reader. */
  readonly list: string;
  /** The word that opens it. */
  readonly at: Slash | undefined;
  readonly focused: boolean;
  readonly options: readonly O[];
  readonly keyOf: (option: O) => string;
  /** Enter sends no message while the menu is open, even when it found nothing. */
  readonly holds?: boolean;
  /** The menu stays closed while it has no row, and says nothing of it. */
  readonly quiet?: boolean;
  readonly onPick: (option: O, at: Slash) => void;
}

/** No row was brought in hand, so the first one is. */
const UNMARKED = { query: "", key: "", byKey: false };

export type ComposerMenu<O> = ReturnType<typeof useComposerMenu<O>>;

export function useComposerMenu<O>(menu: MenuOf<O>) {
  const { list, at, focused, options, keyOf, holds, quiet, onPick } = menu;
  // Escape closes the menu until the person has left that word, as in T3 Code.
  const [closed, setClosed] = useState(false);
  const [mark, setMark] = useState(UNMARKED);
  if (at === undefined && closed) setClosed(false);
  const shows = quiet !== true || options.length > 0;
  const open = at !== undefined && focused && !closed && shows;
  // Each time it opens it starts at the first row, not at the one that was in hand before.
  if (!open && mark !== UNMARKED) setMark(UNMARKED);
  const marked = mark.query === at?.query ? mark : undefined;
  const active = options.find((option) => keyOf(option) === marked?.key) ?? options[0];
  const idOf = (option: O) => `${list}-${encodeURIComponent(keyOf(option))}`;
  const point = (option: O | undefined, byKey = false) => {
    if (at !== undefined && option !== undefined)
      setMark({ query: at.query, key: keyOf(option), byKey });
  };
  const pick = (option = active) => {
    if (at !== undefined && option !== undefined) onPick(option, at);
  };
  /** Whether the menu took the key. */
  const takesKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const { key, shiftKey, altKey, metaKey, ctrlKey, keyCode } = event;
    const { isComposing } = event.nativeEvent;
    const press = { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode };
    const does = open ? menuKey(press, options.length, holds) : undefined;
    if (does === undefined) return false;
    event.preventDefault();
    if (does === "close") setClosed(true);
    else if (does === "pick") pick();
    else if (does !== "hold" && active !== undefined)
      point(options[highlighted(options.indexOf(active), does, options.length)], true);
    return true;
  };
  const listed = open && active !== undefined;
  return {
    list,
    open,
    options,
    active,
    /** The arrows brought the row in hand there, so the list scrolls to it. */
    byKey: marked?.byKey === true,
    idOf,
    keyOf,
    point,
    pick,
    takesKey,
    reopen: () => setClosed(false),
    field: listed ? { "aria-controls": list, "aria-activedescendant": idOf(active) } : {},
  };
}
