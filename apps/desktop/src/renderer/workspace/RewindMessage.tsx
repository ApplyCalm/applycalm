// "Edit from here" on a message of the person's: a pencil beside Copy, as T3 Code's
// RevertUserMessageButton, and the question that says what goes back and what can't.
import { ConfirmDialog, IconButton } from "@applycalm/ui";
import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { boxes } from "./box-draft.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";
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
  const blocked = takeBlock(box);
  if (off === "working" || blocked === "sending") return t("feed.editFromWorking");
  if (off === "asked") return t("feed.editFromAsked");
  if (off === "held") return t("feed.editFromHeld");
  if (edit !== undefined) return t("feed.finishEdit");
  return blocked === "model" ? t("composer.stash.model") : undefined;
}

export function RewindMessage({ item }: { readonly item: Person }) {
  const { t } = useTranslation();
  const application = useDraftKey();
  const actions = useRunActions();
  const why = useOffWords(application, actions?.rewind?.off);
  const [asking, setAsking] = useState(false);
  const agreed = useRef(false);
  if (actions?.rewind === undefined || item.editFrom === undefined) return null;
  return (
    <span className={asking ? "flex" : `flex ${HIDDEN}`}>
      <IconButton
        size="small"
        icon={Pencil}
        name={t("feed.editFrom")}
        title={why ?? t("feed.editFrom")}
        disabled={why !== undefined}
        onClick={() => {
          agreed.current = false;
          setAsking(true);
        }}
      />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("feed.editFromTitle")}
        confirm={t("feed.editFrom")}
        confirmKind="main"
        cancel={t("feed.cancel")}
        // The button goes with the message, so the box it comes back to takes the keys.
        finalFocus={() => (agreed.current && document.getElementById(COMPOSER_FIELD)) || true}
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
