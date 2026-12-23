// The state of the message box's "@" menu: the agent menu's models, and the pick of one.
import { type RefObject, useLayoutEffect, useRef } from "react";
import type { Agent } from "../../shared/job.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import type { Ask } from "./ask-send.ts";
import type { BoxDraft } from "./box-draft.ts";
import { type AskedModel, askable, namedBy, withoutMention } from "./model-mention.ts";
import { type ModelProps, useModelBrowser } from "./picker-models.ts";
import { type MenuField, useComposerMenu } from "./use-composer-menu.ts";

/** What a box needs for the person to ask a helper on a model they name. */
export interface Asking {
  /** The agent menu's providers and accounts. */
  readonly models: ModelProps;
  readonly ask: Ask;
}

const NO_AGENT: Agent = { account: null, model: null, effort: null, serviceTier: null };
const NO_MODELS: ModelProps = { agent: NO_AGENT, accounts: [], settingsOpen: true };
const keyOf = ({ key }: AskedModel): string => key;

interface Box {
  readonly text: string;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly asking: Asking | undefined;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

export type ModelMenu = ReturnType<typeof useModelMenu>;

export function useModelMenu({ text, change, asking, field }: Box, place: MenuField) {
  const at = asking && place.mention;
  const reads = at !== undefined && place.focused;
  const { searchGroups, searchStatus, cliReading } = useModelBrowser(
    asking?.models ?? NO_MODELS,
    readCatalog,
    reads,
    true,
  );
  const reading = cliReading || searchStatus === "loading";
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
    options: at === undefined ? [] : namedBy(askable(searchGroups), at.query),
    keyOf,
    waits: reading,
    onPick: (model, named) => {
      const left = withoutMention(text, named);
      caret.current = left.caret;
      place.setCaret(left.caret);
      change((now) => ({ ...now, text: left.text, asks: model, unsent: false }));
    },
  });
  return { ...menu, reading };
}
