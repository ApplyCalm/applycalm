// The message box of an open application. While the person changes a queued message, the box holds
// that message in place of what they were writing, which comes back after (queued-edit.ts).
import { type ComponentProps, useEffect, useRef } from "react";
import type { JobView } from "../../shared/job.ts";
import { useFocusOnArrival, useGoOn } from "../frame/next-waiting.ts";
import type { Settings } from "../../shared/settings.ts";
import type { Ask } from "./ask-send.ts";
import { boxes } from "./box-draft.ts";
import { Composer } from "./Composer.tsx";
import { cameBack } from "./edit-from.ts";
import { focusFieldEnd } from "./field-end.ts";
import { DraftOwnerContext, useKept } from "./kept.ts";
import { type Editing, editBox, editGone, edits, saveEdit } from "./queued-edit.ts";
import { settingsModels } from "./settings-models.ts";
import { openSide } from "./side-box.ts";
import { StopNotice } from "./StopNotice.tsx";

/** Gives the box the keys, after its last word, as an edit begins or a message comes back. */
function useFocusOnEdit(application: string, edit: Editing | undefined): void {
  const [times] = useKept(cameBack, application);
  const last = useRef({ application, edit, times });
  useEffect(() => {
    const before = last.current;
    last.current = { application, edit, times };
    if (before.application !== application) return;
    if ((before.edit !== edit && edit !== undefined) || before.times !== times) focusFieldEnd();
  }, [application, edit, times]);
}

interface QueuedComposerProps extends ComponentProps<typeof Composer> {
  readonly application: string;
  /** The application, once it is read. */
  readonly view: JobView | undefined;
  readonly settings: Settings;
}

export function QueuedComposer(props: QueuedComposerProps) {
  const { application, view, settings, ...box } = props;
  const messages = view?.messages;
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
  const ask: Ask = (asked) => window.applycalm.askHelper({ application, ...asked });
  // Neither menu opens over a change of words, or before the application is read.
  const menus = view &&
    edit === undefined &&
    box.off === undefined && {
      clearing: {
        can: view.canClear === true,
        clear: () => window.applycalm.clearJobMessages(application),
      },
      aside: {
        open: (asked: Parameters<typeof openSide>[1]) =>
          void openSide(
            { application, agent: view.agent, ask: window.applycalm.askSideChat },
            asked,
          ),
      },
      asking: { models: settingsModels(view.agent, settings), ask },
      // The agent is told what a message mentions once the site is confirmed, as with its files.
      mentioning: view.takesPictures ? application : undefined,
    };
  // Files go with a new message alone, so the box takes none for a change of words.
  const words = {
    onSend: save,
    attach: undefined,
    dropsOf: undefined,
    goOn: undefined,
    sent: undefined,
  };
  const editing = edit && { editing: true, ...words };
  return (
    <DraftOwnerContext value={edit === undefined ? application : editBox(application)}>
      <StopNotice shown={box.ignoresStop === true} />
      <Composer {...box} goOn={goOn} sent={messages} {...editing} {...menus} />
    </DraftOwnerContext>
  );
}
