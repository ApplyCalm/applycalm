import { Combobox } from "@base-ui/react/combobox";
import { Check, Search } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { FOCUS } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { useInertBehind } from "./inert-behind.ts";

/** One choice of a picker. */
export interface PickerChoice {
  readonly value: string;
  readonly label: string;
  /** A name that reads left to right in both languages, such as the name of a model. */
  readonly ltr?: boolean | undefined;
  /** Quiet words after the name, such as the model's own default. */
  readonly note?: string | undefined;
  /** An icon before the name, such as the mark of a status. */
  readonly mark?: ReactNode;
}

/** A group of choices with one current choice, such as the language. */
export interface PickerGroup {
  readonly label?: string | undefined;
  readonly choices: readonly PickerChoice[];
  readonly selected: string | null;
  readonly onPick: (value: string) => void;
}

/** The words of the search box, and those shown when nothing matches it. */
export interface PickerWords {
  readonly search: string;
  readonly none: string;
}

interface SearchPickerProps {
  readonly part: string;
  /** The picker's name, read aloud, as the trigger shows the current choice. */
  readonly label: string;
  /** The look of the trigger, which shows `trigger`. */
  readonly triggerClass: string;
  readonly trigger: ReactNode;
  readonly disabled?: boolean | undefined;
  readonly groups: readonly PickerGroup[];
  readonly words: PickerWords;
  readonly side: "top" | "bottom";
  readonly align: "start" | "end";
  /** The popup's width and its gap from the trigger. */
  readonly popupClass: string;
}

interface Item extends PickerChoice {
  readonly group: number;
  readonly key: string;
}

interface ItemGroup {
  readonly label: string | undefined;
  readonly items: readonly Item[];
}

const ITEM =
  "flex h-8 items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken";

function itemGroups(groups: readonly PickerGroup[]): ItemGroup[] {
  return groups.map((group, index) => ({
    label: group.label,
    items: group.choices.map((choice) => ({
      ...choice,
      group: index,
      key: `${index}:${choice.value}`,
    })),
  }));
}

function Choice({ item }: { readonly item: Item }) {
  return (
    <Combobox.Item value={item} className={ITEM}>
      {item.mark}
      <span className="flex-1 truncate">
        {item.ltr === true ? <bdi dir="ltr">{item.label}</bdi> : item.label}
      </span>
      {item.note === undefined ? null : (
        <span className="text-small text-ink-muted">{item.note}</span>
      )}
      <Combobox.ItemIndicator>
        <Icon icon={Check} />
      </Combobox.ItemIndicator>
    </Combobox.Item>
  );
}

/**
 * Types `letters` at the end of `field` as keys would. Base UI lights the first choice a search
 * finds only for an input that names its kind, and React reads it through the input's setter.
 */
/** Whether a key types a letter into the search, rather than moving or choosing. */
function typesLetter(key: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">): boolean {
  if (key.ctrlKey || key.metaKey || key.altKey) return false;
  return key.key.length === 1 && key.key !== " ";
}

const nothing = (): void => undefined;

/**
 * Adds the page's letters to `typed` until the returned function is called. Base UI gives the
 * search box the keys a frame after the list draws, and until then the page behind is inert and
 * the keys sit on the body.
 */
function catchLetters(typed: { current: string }): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (!typesLetter(event) || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    typed.current += event.key;
  };
  document.addEventListener("keydown", onKey, true);
  return () => document.removeEventListener("keydown", onKey, true);
}

function typeInto(field: HTMLInputElement, letters: string): void {
  if (!Reflect.set(HTMLInputElement.prototype, "value", field.value + letters, field))
    throw new Error("The search box took no letters");
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText", data: letters }),
  );
}

interface SearchBoxProps {
  readonly words: PickerWords;
  /** Hands over, once, the letters typed on the closed button, as the box gets the keys. */
  readonly takeTyped: () => string;
}

/** The search box at the top of the popup, as T3 Code's pickers have it. */
function SearchBox({ words, takeTyped }: SearchBoxProps) {
  return (
    <label className="relative mb-1 flex cursor-text items-center px-2">
      <Icon icon={Search} className="pointer-events-none absolute start-2 text-ink-muted" />
      {/* Typed words may run against the page's direction, so both ends keep the icon's room.
          Empty, the box runs the page's way, so its placeholder starts beside the icon. */}
      <Combobox.Input
        onFocus={(event) => {
          const letters = takeTyped();
          if (letters !== "") typeInto(event.currentTarget, letters);
        }}
        dir="auto"
        aria-label={words.search}
        placeholder={words.search}
        className="h-9 w-full border-b border-line-strong bg-transparent px-6 text-body outline-none placeholder:text-ink-muted placeholder-shown:[direction:inherit] focus:border-accent"
      />
    </label>
  );
}

interface TriggerProps {
  readonly props: SearchPickerProps;
  /** Opens the list with a letter typed on the closed button as its search. */
  readonly onLetter: (letter: string) => void;
}

function Trigger({ props, onLetter }: TriggerProps) {
  return (
    <Combobox.Trigger
      data-part={props.part}
      aria-label={props.label}
      className={`${props.triggerClass} ${FOCUS}`}
      // Base UI would pick the first choice the letter starts, unseen, so the letter searches.
      onKeyDown={(event) => {
        if (!typesLetter(event)) return;
        event.preventBaseUIHandler();
        event.preventDefault();
        onLetter(event.key);
      }}
    >
      {props.trigger}
    </Combobox.Trigger>
  );
}

interface PopupProps {
  readonly props: SearchPickerProps;
  readonly takeTyped: () => string;
}

function Popup({ props, takeTyped }: PopupProps) {
  const { hold, release } = useInertBehind();
  return (
    // On the body, not inside the window that opened it, so the window is inert behind it too.
    <Combobox.Portal container={document.body}>
      <Combobox.Positioner side={props.side} align={props.align} className="z-30">
        <Combobox.Popup
          ref={hold}
          data-part="picker"
          aria-label={props.label}
          // The page behind is inert, so Tab keeps to the search box, the list's one stop, as a
          // dialog keeps the keys.
          onKeyDown={(event) => {
            if (event.key === "Tab") event.preventDefault();
          }}
          // Runs on every close, before the focus goes back to the trigger, as the dialogs do.
          finalFocus={() => {
            release();
            return true;
          }}
          className={`${props.popupClass} flex max-h-96 flex-col rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none`}
        >
          <SearchBox words={props.words} takeTyped={takeTyped} />
          <Combobox.Empty className="px-2 py-2 text-small text-ink-muted empty:hidden">
            {props.words.none}
          </Combobox.Empty>
          <Combobox.List className="min-h-0 overflow-y-auto">
            {(group: ItemGroup) => (
              <Combobox.Group key={group.items[0]?.group} items={group.items}>
                {group.label === undefined ? null : (
                  <Combobox.GroupLabel className="px-2 pt-2 pb-1 text-small text-ink-muted">
                    {group.label}
                  </Combobox.GroupLabel>
                )}
                <Combobox.Collection>
                  {(item: Item) => <Choice key={item.key} item={item} />}
                </Combobox.Collection>
              </Combobox.Group>
            )}
          </Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  );
}

/**
 * Whether the list is open, what its search holds, and the letters typed on the closed button
 * that the search box has yet to take. The search empties as the list closes.
 */
function useSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const typed = useRef("");
  const stop = useRef(nothing);
  useEffect(() => () => stop.current(), []);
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
    openWith: (letter: string) => {
      typed.current += letter;
      stop.current();
      stop.current = catchLetters(typed);
      setOpen(true);
    },
  };
}

/**
 * A button that opens a list to pick from, with a search box over the list, as T3 Code's branch
 * and model pickers are. Each group keeps one current choice; a pick closes the list.
 */
export function SearchPicker(props: SearchPickerProps) {
  const search = useSearch();
  const { contains } = Combobox.useFilter();
  const groups = itemGroups(props.groups);
  const chosen = groups.flatMap((group) =>
    group.items.filter((item) => props.groups[item.group]?.selected === item.value),
  );
  const pick = (item: Item | undefined) => {
    if (item !== undefined) props.groups[item.group]?.onPick(item.value);
    search.setOpen(false);
  };
  const shared = {
    items: groups,
    open: search.open,
    onOpenChange: search.setOpen,
    inputValue: search.query,
    onInputValueChange: search.setQuery,
    autoHighlight: true,
    // The page waits behind the list, inert as behind a dialog (Question 82), by the popup's own
    // hold. Base UI's modal list would add a hidden button named in English.
    modal: false,
    disabled: props.disabled,
    isItemEqualToValue: (item: Item, value: Item) => item.key === value.key,
    itemToStringLabel: (item: Item) => item.label,
    // A name typed with a composed accent matches one stored with a separate mark (T3 Code).
    filter: (item: Item, typed: string) =>
      contains(item.label.normalize("NFC"), typed.normalize("NFC")),
  };
  const body = (
    <>
      <Trigger props={props} onLetter={search.openWith} />
      <Popup props={props} takeTyped={search.takeTyped} />
    </>
  );
  // With more than one group, each keeps its own choice, so the list holds several at once.
  return groups.length > 1 ? (
    <Combobox.Root
      {...shared}
      multiple
      value={chosen}
      onValueChange={(next: Item[]) =>
        pick(next.find((item) => !chosen.some((was) => was.key === item.key)))
      }
    >
      {body}
    </Combobox.Root>
  ) : (
    <Combobox.Root
      {...shared}
      value={chosen[0] ?? null}
      onValueChange={(next: Item | null) =>
        pick(chosen.some((was) => was.key === next?.key) ? undefined : (next ?? undefined))
      }
    >
      {body}
    </Combobox.Root>
  );
}
