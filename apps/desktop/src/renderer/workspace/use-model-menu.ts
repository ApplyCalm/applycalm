// The state of the message box's "@" menu, one list with one search, as T3 Code's: the other
// applications, the profile's entries and the agent menu's models, and the pick of one.
import { type Mention, MENTIONS_MOST } from "@applycalm/core/mentions";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { Agent } from "../../shared/job.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import type { Ask } from "./ask-send.ts";
import type { BoxDraft } from "./box-draft.ts";
import { mentionKey, mentionName, mentionsLeft, withMention } from "./mention-draft.ts";
import { type AskedModel, askable, modelName, named, withoutMention } from "./model-mention.ts";
import { type ModelProps, useModelBrowser } from "./picker-models.ts";
import { starredGroups } from "./starred-models.ts";
import { type MenuField, useComposerMenu } from "./use-composer-menu.ts";
import { useOfferedMentions } from "./use-offered-mentions.ts";

/** What a box needs for the person to ask a helper on a model they name. */
export interface Asking {
  /** The agent menu's providers and accounts. */
  readonly models: ModelProps;
  readonly ask: Ask;
}

const NO_AGENT: Agent = { account: null, model: null, effort: null, serviceTier: null };
const NO_MODELS: ModelProps = { agent: NO_AGENT, accounts: [], settingsOpen: true };

/** A row of the menu. */
export type MenuOption =
  | { readonly kind: "model"; readonly key: string; readonly model: AskedModel }
  | { readonly kind: Mention["kind"]; readonly key: string; readonly mention: Mention };

const keyOf = ({ key }: MenuOption): string => key;
const nameOf = (option: MenuOption): string =>
  option.kind === "model" ? modelName(option.model) : mentionName(option.mention);

/** Every row there is, by its group: what a message mentions, then the models, as T3 Code's. */
function groupsOf(models: readonly AskedModel[], mentions: readonly Mention[]): MenuOption[][] {
  const rowsOf = (wanted: Mention["kind"]) =>
    mentions
      .filter(({ kind }) => kind === wanted)
      .map((mention) => ({ kind: wanted, key: mentionKey(mention), mention }));
  const asked = models.map((model) => ({ kind: "model" as const, key: model.key, model }));
  return [rowsOf("application"), rowsOf("entry"), asked];
}

interface Box {
  readonly box: BoxDraft;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly asking: Pick<Asking, "models"> | undefined;
  /** The application whose messages may mention things, in a box that takes mentions. */
  readonly mentioning: string | undefined;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

export type ModelMenu = ReturnType<typeof useModelMenu>;

export function useModelMenu({ box, change, asking, mentioning, field }: Box, place: MenuField) {
  const { text } = box;
  const at = asking || mentioning ? place.mention : undefined;
  const reads = at !== undefined && place.focused;
  const { searchGroups, searchStatus, cliReading, favorites } = useModelBrowser(
    asking?.models ?? NO_MODELS,
    readCatalog,
    reads,
    true,
  );
  // The stars the agent menu kept since this box was drawn.
  const { retry } = favorites;
  useEffect(() => {
    if (reads) retry();
  }, [reads, retry]);
  // A helper is told of no mention, so a message that asks one is offered none.
  const offers = box.asks === undefined ? mentioning : undefined;
  const { offered, failed } = useOfferedMentions(offers, place.focused, reads);
  // Nor is a message that mentions something offered a helper's model.
  const asks = asking !== undefined && box.mentions.length === 0;
  const models = asks ? askable(searchGroups, starredGroups(searchGroups, favorites)) : [];
  const reading = asks && (cliReading || searchStatus === "loading");
  // A field whose words the page changes gets the caret at its end, so it is put back.
  const caret = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (caret.current === undefined) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = undefined;
  });
  const menu = useComposerMenu({
    list: "composer-models",
    at,
    focused: place.focused,
    options:
      at === undefined
        ? []
        : named(groupsOf(models, mentionsLeft(offered, box.mentions)), nameOf, at.query),
    keyOf,
    holds: true,
    onPick: (option, word) => {
      const left = withoutMention(text, word);
      caret.current = left.caret;
      place.setCaret(left.caret);
      change((now) => {
        const next = { ...now, text: left.text, unsent: false };
        return option.kind === "model"
          ? { ...next, asks: option.model }
          : withMention(next, option.mention);
      });
    },
  });
  const full = box.mentions.length >= MENTIONS_MOST;
  const modelsLeftOut = asking !== undefined && !asks;
  return {
    ...menu,
    reading,
    offers: offered.length > 0 || modelsLeftOut,
    full,
    modelsLeftOut,
    failed,
  };
}
