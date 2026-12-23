// What stands under a message no turn has read yet, as T3 Code's queue has it
// (QueuedRunsControl.tsx): the mark that says what it waits for, Send now, which sends it into the turn at work,
// Edit, which puts its words in the message box, and Remove, which takes it back.
import { ArrowUp, Pencil, X } from "lucide-react";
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

/** Sends the message into the turn, or takes it back. One that failed says so, and the failure rises. */
function useOnQueued(
  { message, sentAt }: QueuedName,
  act: ((of: QueuedName) => Promise<boolean>) | undefined,
) {
  const [state, setState] = useState<"working" | "failed">();
  const run = async () => {
    setState("working");
    try {
      await act?.({ message, sentAt });
      setState(undefined);
    } catch (error) {
      setState("failed");
      throw error;
    }
  };
  // The next message moves under the pointer, so the second press of a double press is left out.
  const press = ({ detail }: MouseEvent) => {
    if (detail > 1 || state === "working") return;
    toBox();
    void run();
  };
  return { press, failed: state === "failed" };
}

interface WaitingProps extends QueuedRowProps {
  readonly application: string;
}

function WaitingRow({ of, application, steering, filed }: WaitingProps) {
  const { t } = useTranslation();
  const { steerQueued, removeQueued } = useRunActions() ?? {};
  const remove = useOnQueued(of, removeQueued);
  const steer = useOnQueued(of, steerQueued);
  // The box's draft is read so that the row draws again as the person writes.
  useKept(boxes, editBox(application));
  const blocked = isChanged(application);
  const sends = steerQueued !== undefined && !filed;
  const waits = sends ? t("feed.notSent") : t("feed.unread");
  const mark = steering ? t("feed.steering") : waits;
  const failed = remove.failed ? t("feed.removeFailed") : steer.failed && t("feed.steerFailed");
  return (
    <>
      <span role="status" className={failed ? "text-danger" : ""}>
        {failed || mark}
      </span>
      {steering ? null : (
        <span className="flex">
          {sends ? (
            <Button
              size="small"
              kind="plain"
              icon={ArrowUp}
              className="whitespace-nowrap"
              onClick={steer.press}
            >
              {t("feed.steerQueued")}
            </Button>
          ) : null}
          <IconButton
            icon={Pencil}
            name={t("feed.editQueued")}
            title={blocked ? t("feed.finishEdit") : t("feed.editQueued")}
            disabled={blocked}
            onClick={() => startEdit(application, of)}
          />
          <IconButton icon={X} name={t("feed.removeQueued")} onClick={remove.press} />
        </span>
      )}
    </>
  );
}

interface QueuedRowProps {
  readonly of: Editing;
  /** The message is on its way into the turn at work, so nothing changes it any more. */
  readonly steering: boolean;
  /** It holds files or names fields, which only the next turn reads. */
  readonly filed: boolean;
}

/** The mark and the buttons of a queued message, or the way out of its edit. */
export function QueuedRow({ of, ...row }: QueuedRowProps) {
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
        <WaitingRow of={of} application={application} {...row} />
      )}
    </div>
  );
}
