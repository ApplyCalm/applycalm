// The message box of an open application. While the person changes a queued message, the box holds
// that message in place of what they were writing, which comes back after (queued-edit.ts).
import { type ComponentProps, useEffect, useRef } from "react";
import type { JobView } from "../../shared/job.ts";
import { useFocusOnArrival, useGoOn } from "../frame/next-waiting.ts";
import { boxes } from "./box-draft.ts";
import { Composer } from "./Composer.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { DraftOwnerContext, useKept } from "./kept.ts";
import { type Editing, editBox, editGone, edits, saveEdit } from "./queued-edit.ts";

/** Gives the box the keys as an edit begins, after its last word. */
function useFocusOnEdit(application: string, edit: Editing | undefined): void {
  const last = useRef({ application, edit });
  useEffect(() => {
    const began = last.current.application === application && last.current.edit !== edit;
    last.current = { application, edit };
    const field = document.getElementById(COMPOSER_FIELD);
    if (!began || edit === undefined || !(field instanceof HTMLTextAreaElement)) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, [application, edit]);
}

interface QueuedComposerProps extends ComponentProps<typeof Composer> {
  readonly application: string;
  readonly messages: JobView["messages"] | undefined;
  /** Whether /clear has anything to clear, once the application is read. */
  readonly canClear: boolean | undefined;
}

export function QueuedComposer(props: QueuedComposerProps) {
  const { application, messages, canClear, ...box } = props;
  const [edit] = useKept(edits, application);
  const goOn = useGoOn();
  const [{ sending = false }] = useKept(boxes, editBox(application));
  useFocusOnEdit(application, edit);
  useFocusOnArrival();
  useEffect(() => {
    // A change on its way hears from the store whether it was kept.
    if (messages === undefined || sending) return;
    const queued = messages.flatMap(({ queued: message, sentAt }) =>
      message === undefined ? [] : [{ message, sentAt }],
    );
    editGone(application, queued);
  }, [application, messages, sending]);
  const save = async (text: string) => {
    await saveEdit(application, text, window.applycalm.editJobMessage);
    return undefined;
  };
  const clearing =
    canClear === undefined || edit !== undefined || box.off !== undefined
      ? undefined
      : { can: canClear, clear: () => window.applycalm.clearJobMessages(application) };
  // Files go with a new message alone, so the box takes none for a change of words.
  const words = { onSend: save, attach: undefined, dropsOf: undefined, goOn: undefined };
  const editing = edit && { editing: true, ...words };
  return (
    <DraftOwnerContext value={edit === undefined ? application : editBox(application)}>
      <Composer {...box} goOn={goOn} {...editing} clearing={clearing} />
    </DraftOwnerContext>
  );
}
