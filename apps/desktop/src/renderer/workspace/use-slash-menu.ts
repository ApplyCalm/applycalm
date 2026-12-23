// The state of the message box's "/" menu, whose keys and focus stay with the box's field.
import { type KeyboardEvent, type SyntheticEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BoxDraft } from "./box-draft.ts";
import {
  highlighted,
  isCommand,
  menuKey,
  offered,
  slashAt,
  withoutSlash,
} from "./slash-commands.ts";

/** The person's /clear, in a box that has one. */
export interface Clearing {
  /** Something was said since the last clear. */
  readonly can: boolean;
  readonly clear: () => Promise<unknown>;
}

interface Box {
  readonly text: string;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly clearing: Clearing | undefined;
}

export interface Command {
  readonly name: "clear";
  readonly about: string;
}

export const COMMAND_LIST = "composer-commands";
export const commandId = ({ name }: Command): string => `${COMMAND_LIST}-${name}`;

/** Clears, and says over the box when it was not kept. The failure rises to the page's console. */
async function cleared({ clear }: Clearing, change: Box["change"]): Promise<void> {
  try {
    await clear();
  } catch (error) {
    change((now) => ({ ...now, unsent: "notCleared" }));
    throw error;
  }
}

/** What the open menu offers for `query`, or the words it says when that is nothing. */
function useCommands(can: boolean) {
  const { t } = useTranslation();
  const all: readonly Command[] = [{ name: "clear", about: t("composer.clearAbout") }];
  return (query: string) => {
    const found = offered(all, query);
    const none = found.length === 0 ? t("composer.noCommand") : t("composer.nothingToClear");
    return { options: can ? found : [], none };
  };
}

/** Where the field's caret is, and whether the field has the keys. */
function useField() {
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const onSelect = ({ currentTarget }: SyntheticEvent<HTMLTextAreaElement>) =>
    setCaret(currentTarget.selectionStart);
  const events = {
    onSelect,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
  return { caret, setCaret, focused, events, onSelect };
}

export type SlashMenu = ReturnType<typeof useSlashMenu>;

export function useSlashMenu({ text, change, clearing }: Box) {
  const { caret, setCaret, focused, events, onSelect } = useField();
  // Escape closes the menu until the person has left that word, as in T3 Code.
  const [closed, setClosed] = useState(false);
  const [mark, setMark] = useState({ query: "", at: 0 });
  const commandsFor = useCommands(clearing?.can === true);
  const slash = clearing && slashAt(text, caret);
  if (slash === undefined && closed) setClosed(false);
  const open = slash !== undefined && focused && !closed;
  const { options, none } = commandsFor(slash?.query ?? "");
  const active = options[mark.query === slash?.query ? mark.at : 0];
  const run = (rest: string) => {
    if (clearing === undefined) return;
    change((now) => ({ ...now, text: rest, unsent: false }));
    void cleared(clearing, change);
  };
  const pick = (command: Command) => {
    if (slash !== undefined) run(withoutSlash(text, slash, command.name));
  };
  const point = (command: Command | undefined) => {
    if (slash !== undefined && command !== undefined)
      setMark({ query: slash.query, at: options.indexOf(command) });
  };
  /** Whether the menu took the key. */
  const takesKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const { key, shiftKey, altKey, metaKey, ctrlKey, keyCode } = event;
    const { isComposing } = event.nativeEvent;
    const press = { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode };
    const does = open ? menuKey(press, options.length) : undefined;
    if (does === undefined) return false;
    event.preventDefault();
    if (does === "close") setClosed(true);
    else if (active === undefined) return true;
    else if (does === "pick") pick(active);
    else point(options[highlighted(options.indexOf(active), does, options.length)]);
    return true;
  };
  /** Opens the menu on the box's command, wherever the caret stood. */
  const reopen = () => {
    const typed = text.trim();
    change((now) => ({ ...now, text: typed }));
    setCaret(typed.length);
    setClosed(false);
  };
  /** Whether what is sent is the command and no message. With nothing to clear, the menu says so. */
  const takesSend = (): boolean => {
    if (clearing === undefined || !isCommand(text, "clear")) return false;
    if (clearing.can) run("");
    else reopen();
    return true;
  };
  const listed = open && active !== undefined;
  const field = {
    ...events,
    ...(clearing && ({ "aria-autocomplete": "list", "aria-haspopup": "listbox" } as const)),
    ...(listed && { "aria-controls": COMMAND_LIST, "aria-activedescendant": commandId(active) }),
  };
  return { open, options, none, active, pick, point, takesKey, takesSend, field, onSelect };
}
