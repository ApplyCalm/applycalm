// The state of the message box's "/" menu.
import { useTranslation } from "react-i18next";
import type { BoxDraft } from "./box-draft.ts";
import { isCommand, offered, slashAt, withoutSlash } from "./slash-commands.ts";
import { type MenuField, useComposerMenu } from "./use-composer-menu.ts";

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

interface Command {
  readonly name: "clear";
  /** What the person types for it. */
  readonly typed: string;
  readonly about: string;
}

const nameOf = ({ name }: Command): string => name;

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
  const all: readonly Command[] = [
    { name: "clear", typed: "/clear", about: t("composer.clearAbout") },
  ];
  return (query: string) => {
    const found = offered(all, query);
    const none = found.length === 0 ? t("composer.noCommand") : t("composer.nothingToClear");
    return { options: can ? found : [], none };
  };
}

export type SlashMenu = ReturnType<typeof useSlashMenu>;

export function useSlashMenu({ text, change, clearing }: Box, place: MenuField) {
  const commandsFor = useCommands(clearing?.can === true);
  const at = clearing && slashAt(text, place.caret);
  const { options, none } = commandsFor(at?.query ?? "");
  const run = (rest: string) => {
    if (clearing === undefined) return;
    change((now) => ({ ...now, text: rest, unsent: false }));
    void cleared(clearing, change);
  };
  const menu = useComposerMenu({
    list: "composer-commands",
    at,
    focused: place.focused,
    options,
    keyOf: nameOf,
    onPick: (_, slash) => run(withoutSlash(text, slash)),
  });
  /** Opens the menu on the box's command, wherever the caret stood. */
  const reopen = () => {
    const typed = text.trim();
    change((now) => ({ ...now, text: typed }));
    place.setCaret(typed.length);
    menu.reopen();
  };
  /** Whether what is sent is the command and no message. With nothing to clear, the menu says so. */
  const takesSend = (): boolean => {
    if (clearing === undefined || !isCommand(text, "clear")) return false;
    if (clearing.can) run("");
    else reopen();
    return true;
  };
  return { ...menu, none, takesSend };
}
