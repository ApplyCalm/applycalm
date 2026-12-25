// The menus a word of the message box opens: "/" for a command, and "@" for a model to ask or for
// what the message mentions.
import type { Mention } from "@applycalm/core/mentions";
import { type ChangeEvent, type KeyboardEvent, type RefObject, useState } from "react";
import { type BoxDraft, boxes, takesModel } from "./box-draft.ts";
import { withoutMentionOf } from "./mention-draft.ts";
import { useMenuField } from "./use-composer-menu.ts";
import { type Asking, useModelMenu } from "./use-model-menu.ts";
import { type RecallOf, useRecall } from "./use-recall.ts";
import { type Aside, type Clearing, useSlashMenu } from "./use-slash-menu.ts";

interface Box extends RecallOf {
  readonly box: BoxDraft;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly clearing?: Clearing | undefined;
  readonly aside?: Aside | undefined;
  readonly asking?: Asking | undefined;
  /** The application whose messages may mention others and the profile. */
  readonly mentioning?: string | undefined;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

/** Takes out what the message mentions, and says which one went until its mentions change again. */
function useRemoval({ draftKey, box: { mentions }, change }: Box) {
  const [last, setLast] = useState<{ mention: Mention; left: BoxDraft["mentions"] }>();
  if (last !== undefined && last.left !== mentions) setLast(undefined);
  return {
    removed: last?.mention,
    removeMention: (mention: Mention) => {
      change((now) => withoutMentionOf(now, mention));
      setLast({ mention, left: boxes.get(draftKey).mentions });
    },
  };
}

const NOTHING = { asking: undefined, mentioning: undefined };
const NO_COMMANDS = { clearing: undefined, aside: undefined };

export type BoxMenus = ReturnType<typeof useBoxMenus>;

/** Whether the key takes away what stands before the words, as it would a word there. */
function erases({ key, nativeEvent, currentTarget }: KeyboardEvent<HTMLTextAreaElement>): boolean {
  const { selectionStart, selectionEnd } = currentTarget;
  return (
    key === "Backspace" && !nativeEvent.isComposing && selectionStart === 0 && selectionEnd === 0
  );
}

export function useBoxMenus({ box, change, field, ...offered }: Box) {
  const { text, asks, mentions, held = false } = box;
  // Words on their way to a helper take no change, so no menu opens and their model stays.
  const { clearing, aside } = held ? NO_COMMANDS : offered;
  const { asking, mentioning } = takesModel(box) ? offered : NOTHING;
  const place = useMenuField(text);
  const commands = useSlashMenu({ text, asks, change, clearing, aside }, place);
  const models = useModelMenu({ box, change, field, asking, mentioning }, place);
  const recalls = useRecall({ box, change, ...offered });
  const removal = useRemoval({ box, change, field, ...offered });
  const removeModel = () => {
    change((now) => ({ ...now, asks: undefined }));
    field.current?.focus();
  };
  const offers = (clearing ?? aside ?? asking) !== undefined;
  return {
    commands,
    models,
    removeModel,
    removal,
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      recalls.onChange();
      place.onChange(event);
    },
    /** Whether a menu, a message sent before or what stands before the words took the key. */
    takesKey: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (commands.takesKey(event) || models.takesKey(event)) return true;
      if (recalls.takesKey(event)) return true;
      const last = mentions.at(-1);
      if (held || !erases(event) || (asks ?? last) === undefined) return false;
      event.preventDefault();
      if (asks !== undefined) removeModel();
      // A key held to erase the words stops at what the message mentions.
      else if (last !== undefined && !event.repeat) removal.removeMention(last);
      return true;
    },
    field: {
      ...place.events,
      ...(offers && ({ "aria-autocomplete": "list", "aria-haspopup": "listbox" } as const)),
      ...commands.field,
      ...models.field,
    },
  };
}
