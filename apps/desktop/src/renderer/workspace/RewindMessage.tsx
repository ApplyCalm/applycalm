// "Edit from here" on a message of the person's: a pencil beside Copy, as T3 Code's
// RevertUserMessageButton, and the question that says what goes back and what can't.
import { ConfirmDialog, IconButton } from "@applycalm/ui";
import { Pencil } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { boxes, reads } from "./box-draft.ts";
import { HIDDEN } from "./CopyMessage.tsx";
import { editFrom } from "./edit-from.ts";
import { useDraftKey, useKept } from "./kept.ts";
import { edits } from "./queued-edit.ts";
import { type RunActions, useRunActions } from "./run-actions.ts";
import { takeBlock } from "./stash.ts";

type Person = Extract<FeedItem, { kind: "person" }>;

/** Why it is off now, in the person's words. The box must have room for a message of its own. */
function useOffWords(application: string, off: NonNullable<RunActions["rewind"]>["off"]) {
  const { t } = useTranslation();
  const [box] = useKept(boxes, application);
  const [edit] = useKept(edits, application);
  const [reading] = useKept(reads, application);
  const blocked = takeBlock(box);
  if (off === "working" || blocked === "sending") return t("feed.editFromWorking");
  if (off === "asked") return t("feed.editFromAsked");
  if (off === "held") return t("feed.editFromHeld");
  if (edit !== undefined) return t("feed.finishEdit");
  if (reading > 0) return t("feed.editFromReading");
  return blocked === "model" ? t("composer.stash.model") : undefined;
}

export function RewindMessage({ item }: { readonly item: Person }) {
  const { t } = useTranslation();
  const application = useDraftKey();
  const actions = useRunActions();
  const why = useOffWords(application, actions?.rewind?.off);
  const reason = useId();
  const [asking, setAsking] = useState(false);
  const agreed = useRef(false);
  if (actions?.rewind === undefined || item.editFrom === undefined) return null;
  return (
    <span className={`flex ${HIDDEN}`} data-asking={asking ? "" : undefined}>
      <IconButton
        size="small"
        icon={Pencil}
        name={t("feed.editFrom")}
        title={why ?? t("feed.editFrom")}
        // The keyboard still reaches it, so a screen reader can say why it is off.
        aria-disabled={why !== undefined}
        aria-describedby={why === undefined ? undefined : reason}
        className="aria-disabled:text-line-strong aria-disabled:hover:bg-transparent"
        onClick={() => {
          if (why !== undefined) return;
          agreed.current = false;
          setAsking(true);
        }}
      />
      {why === undefined ? null : (
        <span id={reason} className="sr-only">
          {why}
        </span>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("feed.editFromTitle")}
        confirm={t("feed.editFrom")}
        confirmKind="main"
        cancel={t("feed.cancel")}
        // The box takes the keys once the message is back in it (QueuedComposer.tsx).
        finalFocus={() => !agreed.current}
        onConfirm={() => {
          agreed.current = true;
          setAsking(false);
          void editFrom(application, item, actions);
        }}
      >
        <p>{t("feed.editFromTold")}</p>
        <p>{t("feed.editFromForm")}</p>
        <p>{t("feed.editFromStays")}</p>
      </ConfirmDialog>
    </span>
  );
}
