// The state of the message box's "/" menu.
import { useTranslation } from "react-i18next";
import type { BoxDraft } from "./box-draft.ts";
import { isCommand, offered, sideQuestion, slashAt, withoutSlash } from "./slash-commands.ts";
import { type MenuField, useComposerMenu } from "./use-composer-menu.ts";

/** The person's /clear, in a box that has one. */
export interface Clearing {
  /** Something was said since the last clear. */
  readonly can: boolean;
  readonly clear: () => Promise<unknown>;
}

/** The person's /side and /btw, in a box that has a side chat: opens it with what they wrote. */
export interface Aside {
  readonly open: (asked: Pick<BoxDraft, "text" | "asks">) => void;
}

interface Box extends Pick<BoxDraft, "text" | "asks"> {
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly clearing: Clearing | undefined;
  readonly aside: Aside | undefined;
}

interface Command {
  readonly name: "clear" | "side" | "btw";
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

/** What the open menu offers for a query, or the words it says when that is nothing. */
function useCommands({ clearing, aside }: Pick<Box, "clearing" | "aside">) {
  const { t } = useTranslation();
  const about = t("composer.sideAbout");
  const clear: Command = { name: "clear", typed: "/clear", about: t("composer.clearAbout") };
  const side: readonly Command[] = [
    { name: "side", typed: "/side", about },
    { name: "btw", typed: "/btw", about },
  ];
  const all = [...(clearing ? [clear] : []), ...(aside ? side : [])];
  return (query: string) => {
    const found = offered(all, query);
    const options = found.filter(({ name }) => {
      if (name === "clear") return clearing?.can === true;
      // The two open the same, so the list names /btw to a person who types it.
      return name === "side" || !found.some((other) => other.name === "side");
    });
    const none = found.length === 0 ? t("composer.noCommand") : t("composer.nothingToClear");
    return { options, none };
  };
}

export type SlashMenu = ReturnType<typeof useSlashMenu>;

export function useSlashMenu({ text, asks, change, clearing, aside }: Box, place: MenuField) {
  const commandsFor = useCommands({ clearing, aside });
  const at = (clearing ?? aside) && slashAt(text, place.caret);
  const { options, none } = commandsFor(at?.query ?? "");
  const clear = (rest: string) => {
    if (clearing === undefined) return;
    change((now) => ({ ...now, text: rest, unsent: false }));
    void cleared(clearing, change);
  };
  /** Opens the side chat on `question`, with the model the box names, and leaves `rest` here. */
  const side = (question: string, rest: string) => {
    const goes = question === "" ? undefined : asks;
    change((now) => ({
      ...now,
      text: rest,
      asks: goes === undefined ? now.asks : undefined,
      unsent: false,
    }));
    aside?.open({ text: question, asks: goes });
  };
  const menu = useComposerMenu({
    list: "composer-commands",
    at,
    focused: place.focused,
    options,
    keyOf: nameOf,
    onPick: ({ name }, slash) => {
      const rest = withoutSlash(text, slash);
      if (name === "clear") clear(rest);
      else side("", rest);
    },
  });
  /** Opens the menu on the box's command, wherever the caret stood. */
  const reopen = () => {
    const typed = text.trim();
    change((now) => ({ ...now, text: typed }));
    place.setCaret(typed.length);
    menu.reopen();
  };
  /**
   * Whether what is sent is a command and no message to the agent. With nothing to clear, the menu
   * says so.
   */
  const takesSend = (): boolean => {
    const question = aside && sideQuestion(text);
    if (question !== undefined) side(question, "");
    if (question !== undefined) return true;
    if (clearing === undefined || !isCommand(text, "clear")) return false;
    if (clearing.can) clear("");
    else reopen();
    return true;
  };
  return { ...menu, none, takesSend };
}
