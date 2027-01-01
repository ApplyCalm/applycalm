import { Combobox } from "@base-ui/react/combobox";
import { Check } from "lucide-react";
import { type ReactElement, type ReactNode, type RefObject, useCallback, useRef } from "react";
import { FOCUS } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { useInertBehind } from "./inert-behind.ts";
import { type PickerWords, SearchBox, typesLetter, useSearch } from "./picker-search.tsx";

/** One choice of a picker. */
export interface PickerChoice {
  readonly value: string;
  readonly label: string;
  /** A name that reads left to right in both languages, such as the name of a model. */
  readonly ltr?: boolean | undefined;
  /** Quiet words after the name, such as the model's own default. */
  readonly note?: string | undefined;
  /** What the choice does, in quiet words under its name. */
  readonly description?: string | undefined;
  /** An icon before the name, such as the mark of a status. */
  readonly mark?: ReactNode;
  /** It is in the list and can't be picked. */
  readonly disabled?: boolean | undefined;
}

/** What a picker offers for typed words that none of its choices holds. */
export interface PickerNew {
  readonly label: (typed: string) => string;
  /** What adding it does, in quiet words under the name. */
  readonly description: string;
  readonly onAdd: (typed: string) => void;
  /** Why the words can't be added, such as too many of them, or undefined where they can. */
  readonly refuses?: ((typed: string) => string | undefined) | undefined;
}

/** Asks to open or close the list, with the event that closed it, as a press or a key. */
type OpenChange = (open: boolean, details?: { readonly event: Event }) => void;

/** A group of choices with one current choice, such as the language. */
export interface PickerGroup {
  readonly label?: string | undefined;
  readonly choices: readonly PickerChoice[];
  readonly selected: string | null;
  readonly onPick: (value: string) => void;
}

interface SearchPickerProps {
  readonly part: string;
  /** The picker's name, read aloud, as the trigger shows the current choice. */
  readonly label: string;
  /** The look of the trigger, which shows `trigger`. */
  readonly triggerClass: string;
  readonly trigger?: ReactNode;
  /** What the pointer reads on the trigger, where that shows no more than an icon. */
  readonly hint?: string | undefined;
  /** Draws the trigger as this element, such as an icon button, in place of `trigger`. */
  readonly render?: ReactElement | undefined;
  /** Whether the list is open, when its caller opens it, as once a picture it lies over is ready. */
  readonly open?: boolean | undefined;
  readonly onOpenChange?: OpenChange | undefined;
  /** Called as the list closes. True leaves the focus to what the pick opened, not the trigger. */
  readonly takesFocus?: (() => boolean) | undefined;
  readonly disabled?: boolean | undefined;
  /** Whether what is chosen, or that nothing is, can't be saved. */
  readonly invalid?: boolean | undefined;
  /** Keep keyboard focus while the choices are being checked. */
  readonly readOnly?: boolean | undefined;
  readonly groups: readonly PickerGroup[];
  /** Lets the person add what they typed, once nothing in the list is like it. */
  readonly adds?: PickerNew | undefined;
  readonly words: PickerWords;
  readonly side: "top" | "bottom";
  readonly align: "start" | "end";
  /** A selector of the element around the button that the list opens at, in place of the button. */
  readonly over?: string | undefined;
  /** The popup's width. */
  readonly popupClass: string;
  /** A line under the choices that holds for all of them, such as when a pick applies. */
  readonly foot?: string | undefined;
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
  "flex min-h-8 items-center gap-2 rounded-control px-2 text-body outline-none data-disabled:text-ink-muted data-highlighted:not-data-disabled:bg-lit";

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

/** The one choice that adds the words `typed`. No choice of the caller's is in its group. */
const newItem = ({ label, description }: PickerNew, typed: string): ItemGroup => ({
  label: undefined,
  items: [{ value: typed, label: label(typed), description, group: -1, key: "new" }],
});

function Choice({ item }: { readonly item: Item }) {
  return (
    <Combobox.Item value={item} disabled={item.disabled} className={ITEM}>
      {item.mark}
      <span className={`min-w-0 flex-1 ${item.description === undefined ? "truncate" : "py-1.5"}`}>
        {item.ltr === true ? <bdi dir="ltr">{item.label}</bdi> : item.label}
        {item.description === undefined ? null : (
          <span className="block text-small text-ink-muted">{item.description}</span>
        )}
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

interface TriggerProps {
  readonly props: SearchPickerProps;
  /** Opens the list with a letter typed on the closed button as its search. */
  readonly onLetter: (letter: string) => void;
  readonly onEscape: () => void;
  readonly button: RefObject<HTMLButtonElement | null>;
}

function Trigger({ props, onLetter, onEscape, button }: TriggerProps) {
  return (
    <Combobox.Trigger
      ref={button}
      render={props.render}
      data-part={props.part}
      aria-label={props.label}
      {...(props.hint === undefined ? {} : { title: props.hint })}
      aria-disabled={props.readOnly || undefined}
      aria-invalid={props.invalid || undefined}
      className={`${props.triggerClass} ${FOCUS}`}
      // Base UI would pick the first choice the letter starts, unseen, so the letter searches.
      onKeyDown={(event) => {
        if (event.key === "Escape") onEscape();
        if (props.readOnly || !typesLetter(event)) return;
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
  readonly search: Pick<ReturnType<typeof useSearch>, "query" | "takeTyped" | "catchTyped">;
  readonly button: RefObject<HTMLButtonElement | null>;
}

/** Where the list opens: at the button, or at the element around it that `over` names. */
const placeOf = (
  { side, align, over }: SearchPickerProps,
  button: RefObject<HTMLButtonElement | null>,
) => ({
  side,
  align,
  anchor: over === undefined ? undefined : () => button.current?.closest(over) ?? null,
});

function Popup({ props, search, button }: PopupProps) {
  const { hold, release } = useInertBehind();
  const { catchTyped } = search;
  // One ref for the popup's life, so the page behind does not turn live and inert at each render.
  const attach = useCallback(
    (shown: HTMLDivElement | null) => {
      const letGo = hold(shown);
      const stopCatching = catchTyped();
      return () => {
        stopCatching();
        letGo?.();
      };
    },
    [hold, catchTyped],
  );
  return (
    // On the body, not inside the window that opened it, so the window is inert behind it too.
    <Combobox.Portal container={document.body}>
      {/* A dialog can open a picker. Its inert backdrop still paints over lower layers. */}
      <Combobox.Positioner {...placeOf(props, button)} sideOffset={4} className="z-60">
        <Combobox.Popup
          ref={attach}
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
            return props.takesFocus?.() !== true;
          }}
          className={`${props.popupClass} flex max-h-96 flex-col rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none`}
        >
          <SearchBox words={props.words} query={search.query} takeTyped={search.takeTyped} />
          <Combobox.Empty className="px-2 py-2 text-small text-ink-muted empty:hidden">
            {props.adds?.refuses?.(search.query.trim()) ?? props.words.none}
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
          {props.foot === undefined ? null : (
            <p className="mt-1 border-t border-line px-2 pt-2 pb-1 text-small text-ink-muted">
              {props.foot}
            </p>
          )}
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  );
}

/**
 * Whether the list is open, by its own search or by its caller. A list its caller opens takes the
 * letters typed on its button while it waits, and the page's once it draws.
 */
function useOpen(props: SearchPickerProps) {
  const search = useSearch();
  const actionsRef = useRef<Combobox.Root.Actions>(null);
  const button = useRef<HTMLButtonElement>(null);
  const setOpen: OpenChange = (next, details) => {
    search.setOpen(next);
    props.onOpenChange?.(next, details);
  };
  return {
    search,
    open: props.open ?? search.open,
    setOpen,
    actionsRef,
    button,
    onOpenChange: (next: boolean, details: Combobox.Root.OpenChangeEventDetails) => {
      if (next && props.readOnly) {
        details.cancel();
        return;
      }
      setOpen(next, details);
      // Finish Base UI's cleanup before a second Escape reaches the still inert sidebar.
      if (details.reason === "escape-key" && actionsRef.current !== null) {
        details.preventUnmountOnClose();
        actionsRef.current.unmount();
      }
    },
    onLetter: (letter: string) => {
      if (props.open === undefined) {
        search.openWith(letter);
        return;
      }
      search.keepTyped(letter);
      props.onOpenChange?.(true);
    },
    // Escape on the button before its caller opens the list drops the ask, and the letters kept.
    onEscape: () => {
      if (props.open === false) setOpen(false);
    },
  };
}

/** The choices of the list, with one for the words typed where a caller lets the person add them. */
function useChoices({ groups, adds }: SearchPickerProps, query: string) {
  const { contains } = Combobox.useFilter();
  // A name typed with a composed accent matches one stored with a separate mark (T3 Code).
  const filter = (item: Item, sought: string) =>
    item.group < 0 || contains(item.label.normalize("NFC"), sought.normalize("NFC"));
  const known = itemGroups(groups);
  const typed = query.trim();
  const refused = adds?.refuses?.(typed);
  const unknown = typed !== "" && !known.some(({ items }) => items.some((at) => filter(at, typed)));
  return {
    groups:
      adds !== undefined && unknown && refused === undefined
        ? [...known, newItem(adds, typed)]
        : known,
    chosen: known.flatMap(({ items }) =>
      items.filter((item) => groups[item.group]?.selected === item.value),
    ),
    filter,
  };
}

/**
 * A button that opens a list to pick from, with a search box over the list, as T3 Code's branch
 * and model pickers are. Each group keeps one current choice; a pick closes the list, by the press
 * or the key that picked.
 */
export function SearchPicker(props: SearchPickerProps) {
  const { search, open, setOpen, actionsRef, button, ...keys } = useOpen(props);
  const { groups, chosen, filter } = useChoices(props, search.query);
  const pick = (item: Item | undefined, details: { readonly event: Event }) => {
    if (!props.readOnly && item !== undefined) {
      if (item.group < 0) props.adds?.onAdd(item.value);
      else props.groups[item.group]?.onPick(item.value);
    }
    setOpen(false, details);
  };
  const shared = {
    items: groups,
    open,
    actionsRef,
    onOpenChange: keys.onOpenChange,
    inputValue: search.query,
    onInputValueChange: search.setQuery,
    autoHighlight: true,
    // The page waits behind the list, inert as behind a dialog (Question 82), by the popup's own
    // hold. Base UI's modal list would add a hidden button named in English.
    modal: false,
    disabled: props.disabled,
    readOnly: props.readOnly,
    // Base UI leaves its hidden field unnamed, so a form with two pickers would hold two alike.
    inputRef: (field: HTMLInputElement | null) => field?.setAttribute("aria-label", props.label),
    isItemEqualToValue: (item: Item, value: Item) => item.key === value.key,
    itemToStringLabel: (item: Item) => item.label,
    filter,
  };
  const body = (
    <>
      <Trigger props={props} onLetter={keys.onLetter} onEscape={keys.onEscape} button={button} />
      <Popup props={props} search={search} button={button} />
    </>
  );
  // With more than one group, each keeps its own choice, so the list holds several at once.
  return props.groups.length > 1 ? (
    <Combobox.Root
      {...shared}
      multiple
      value={chosen}
      onValueChange={(next: Item[], details) =>
        pick(
          next.find((item) => !chosen.some((was) => was.key === item.key)),
          details,
        )
      }
    >
      {body}
    </Combobox.Root>
  ) : (
    <Combobox.Root
      {...shared}
      value={chosen[0] ?? null}
      onValueChange={(next: Item | null, details) =>
        pick(chosen.some((was) => was.key === next?.key) ? undefined : (next ?? undefined), details)
      }
    >
      {body}
    </Combobox.Root>
  );
}
