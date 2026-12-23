// What stands under a message no turn has read yet, as T3 Code's queue has it
// (QueuedRunsControl.tsx): the mark that says so, Edit, which puts its words in the message box,
// and Remove, which takes it back.
import { Pencil, X } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";
import { boxes } from "./box-draft.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { useDraftKey, useKept } from "./kept.ts";
import {
  cancelEdit,
  editBox,
  type Editing,
  edits,
  isChanged,
  isSame,
  type QueuedName,
  startEdit,
} from "./queued-edit.ts";
import { useRunActions } from "./run-actions.ts";

/** Whether the message box holds the queued message `of`. */
export function useIsEdited(of: QueuedName | undefined): boolean {
  const [edit] = useKept(edits, useDraftKey());
  return of !== undefined && isSame(of, edit);
}

const toBox = () => document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });

function EditedRow({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const [{ sending = false }] = useKept(boxes, editBox(application));
  return (
    <>
      <span className="text-ink">{t("feed.editingQueued")}</span>
      <Button
        size="small"
        kind="plain"
        aria-label={t("feed.cancelEdit")}
        disabled={sending}
        onClick={() => {
          cancelEdit(application);
          toBox();
        }}
      >
        {t("feed.cancel")}
      </Button>
    </>
  );
}

/** Takes the message back. A remove that failed says so, and the failure rises. */
function useRemove({ message, sentAt }: QueuedName) {
  const actions = useRunActions();
  const [state, setState] = useState<"removing" | "failed">();
  const remove = async () => {
    setState("removing");
    try {
      await actions?.removeQueued?.({ message, sentAt });
    } catch (error) {
      setState("failed");
      throw error;
    }
  };
  // The next message moves under the pointer, so the second press of a double press is left out.
  const press = ({ detail }: MouseEvent) => {
    if (detail > 1 || state === "removing") return;
    toBox();
    void remove();
  };
  return { press, failed: state === "failed" };
}

function WaitingRow({ of, application }: { readonly of: Editing; readonly application: string }) {
  const { t } = useTranslation();
  const { press, failed } = useRemove(of);
  // The box's draft is read so that the row draws again as the person writes.
  useKept(boxes, editBox(application));
  const blocked = isChanged(application);
  return (
    <>
      <span role="status" className={failed ? "text-danger" : ""}>
        {failed ? t("feed.removeFailed") : t("feed.unread")}
      </span>
      <span className="flex">
        <IconButton
          icon={Pencil}
          name={t("feed.editQueued")}
          title={blocked ? t("feed.finishEdit") : t("feed.editQueued")}
          disabled={blocked}
          onClick={() => startEdit(application, of)}
        />
        <IconButton icon={X} name={t("feed.removeQueued")} onClick={press} />
      </span>
    </>
  );
}

/** The mark and the buttons of a queued message, or the way out of its edit. */
export function QueuedRow({ of }: { readonly of: Editing }) {
  const application = useDraftKey();
  const edited = useIsEdited(of);
  return (
    <div
      data-part="queued"
      className="flex min-h-8 flex-wrap items-center justify-end gap-x-2 text-small text-ink-muted"
    >
      {edited ? (
        <EditedRow application={application} />
      ) : (
        <WaitingRow of={of} application={application} />
      )}
    </div>
  );
}
