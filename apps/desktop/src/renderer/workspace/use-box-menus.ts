// The menus a word of the message box opens: "/" for a command and "@" for a model to ask.
import type { ChangeEvent, KeyboardEvent, RefObject } from "react";
import { type BoxDraft, takesModel } from "./box-draft.ts";
import { useMenuField } from "./use-composer-menu.ts";
import { type Asking, useModelMenu } from "./use-model-menu.ts";
import { type RecallOf, useRecall } from "./use-recall.ts";
import { type Clearing, useSlashMenu } from "./use-slash-menu.ts";

interface Box extends RecallOf {
  readonly box: BoxDraft;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly clearing?: Clearing | undefined;
  readonly asking?: Asking | undefined;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

export type BoxMenus = ReturnType<typeof useBoxMenus>;

/** Whether the key takes away the model that stands before the words, as it would a word there. */
function erases({ key, nativeEvent, currentTarget }: KeyboardEvent<HTMLTextAreaElement>): boolean {
  const { selectionStart, selectionEnd } = currentTarget;
  return (
    key === "Backspace" && !nativeEvent.isComposing && selectionStart === 0 && selectionEnd === 0
  );
}

export function useBoxMenus({ box, change, field, ...offered }: Box) {
  const { text, asks, held = false } = box;
  // Words on their way to a helper take no change, so no menu opens and their model stays.
  const clearing = held ? undefined : offered.clearing;
  const asking = takesModel(box) ? offered.asking : undefined;
  const place = useMenuField(text);
  const commands = useSlashMenu({ text, change, clearing }, place);
  const models = useModelMenu({ text, change, field, asking }, place);
  const recalls = useRecall({ box, change, ...offered });
  const removeModel = () => {
    change((now) => ({ ...now, asks: undefined }));
    field.current?.focus();
  };
  const offers = clearing !== undefined || asking !== undefined;
  return {
    commands,
    models,
    removeModel,
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      recalls.onChange();
      place.onChange(event);
    },
    /** Whether a menu, a message sent before or the model before the words took the key. */
    takesKey: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (commands.takesKey(event) || models.takesKey(event)) return true;
      if (recalls.takesKey(event)) return true;
      if (asks === undefined || held || !erases(event)) return false;
      event.preventDefault();
      removeModel();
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
