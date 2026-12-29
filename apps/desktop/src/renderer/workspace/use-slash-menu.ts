// The state of the message box's "/" menu.
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { BoxDraft } from "./box-draft.ts";
import { withoutMention } from "./model-mention.ts";
import {
  isCommand,
  maybeMonth,
  offered,
  sideQuestion,
  type Slash,
  slashAt,
  withoutSlash,
} from "./slash-commands.ts";
import { type MenuField, useCaretBack, useComposerMenu } from "./use-composer-menu.ts";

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

/** What the box's commands do. One it does not have is undefined. */
export interface Commands {
  /** The person's /model, in a box with an agent menu, which opens. It counts on any line. */
  readonly openModels: (() => void) | undefined;
  readonly clearing: Clearing | undefined;
  readonly aside: Aside | undefined;
}

interface Box extends Pick<BoxDraft, "text" | "asks">, Commands {
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

interface Command {
  readonly name: "model" | "clear" | "side" | "btw";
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
function useCommands({ openModels, clearing, aside }: Commands) {
  const { t } = useTranslation();
  const about = t("composer.sideAbout");
  const model: Command = { name: "model", typed: "/model", about: t("composer.modelAbout") };
  const clear: Command = { name: "clear", typed: "/clear", about: t("composer.clearAbout") };
  const side: readonly Command[] = [
    { name: "side", typed: "/side", about },
    { name: "btw", typed: "/btw", about },
  ];
  const models = openModels ? [model] : [];
  const all = [...models, ...(clearing ? [clear] : []), ...(aside ? side : [])];
  return (query: string, inside: boolean) => {
    const found = offered(inside ? models : all, query);
    const options = found.filter(({ name }) => {
      if (name === "clear") return clearing?.can === true;
      // The two open the same, so the list names /btw to a person who types it.
      return name !== "btw" || !found.some((other) => other.name === "side");
    });
    const none = found.length === 0 ? t("composer.noCommand") : t("composer.nothingToClear");
    return { options, none };
  };
}

export type SlashMenu = ReturnType<typeof useSlashMenu>;

/** The command being written, and what the menu offers for it. */
function useWritten(text: string, place: MenuField, commands: Commands) {
  const commandsFor = useCommands(commands);
  const { openModels, clearing, aside } = commands;
  const first = (openModels ?? clearing ?? aside) && slashAt(text, place.caret);
  if (first !== undefined) return { ...commandsFor(first.query, false), at: first, quiet: false };
  const { slash } = place;
  const found = commandsFor(slash?.query ?? "", true);
  // Enter sends "6,000 SAR /mo", so the command waits there until the word can be no unit.
  const options = slash !== undefined && maybeMonth(text, slash) ? [] : found.options;
  // After other words a slash may be a plain one, so nothing is said of one that names no command.
  return { ...found, options, at: slash, quiet: true };
}

/** Opens the agent menu, and leaves the words around `slash` in the box. */
function useModelCommand(
  { text, change, field, openModels }: Pick<Box, "text" | "change" | "field" | "openModels">,
  place: MenuField,
) {
  const caretBack = useCaretBack(field);
  return (slash: Pick<Slash, "start" | "end">) => {
    const rest = withoutMention(text, slash);
    caretBack(rest.caret);
    place.setCaret(rest.caret);
    // Nothing was sent, so a line that says the last message was not stays.
    change((now) => ({ ...now, text: rest.text }));
    openModels?.();
  };
}

export function useSlashMenu({ text, asks, change, field, ...commands }: Box, place: MenuField) {
  const { openModels, clearing, aside } = commands;
  const { at, options, none, quiet } = useWritten(text, place, commands);
  const model = useModelCommand({ text, change, field, openModels }, place);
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
    quiet,
    keyOf: nameOf,
    onPick: ({ name }, slash) => {
      if (name === "model") return model(slash);
      const rest = withoutSlash(text, slash);
      if (name === "clear") clear(rest);
      else side("", rest);
      return undefined;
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
    if (openModels !== undefined && isCommand(text, "model")) {
      model({ start: 0, end: text.length });
      return true;
    }
    if (clearing === undefined || !isCommand(text, "clear")) return false;
    if (clearing.can) clear("");
    else reopen();
    return true;
  };
  return { ...menu, none, takesSend };
}
