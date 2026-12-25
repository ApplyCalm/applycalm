// What a fork's CV card offers beside its approval: take the CV back to the application it came
// from, or start from another CV. Where a CV came back to, the person can keep the one they had.
import { Button, ConfirmDialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { CornerUpLeft, FileStack, Undo2 } from "lucide-react";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import type { NoBringBack } from "../../shared/forks.ts";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";
import type { ForkCv } from "./fork-item.ts";
import { useRunActions } from "./run-actions.ts";

function whyNot(t: TFunction, reason: NoBringBack, name: string): string {
  const words: Record<NoBringBack, string> = {
    sent: t("fork.refusedSent", { name }),
    archived: t("fork.refusedArchived", { name }),
    closed: t("fork.refusedClosed", { name }),
    working: t("fork.refusedWorking", { name }),
    form: t("fork.refusedForm", { name }),
  };
  return words[reason];
}

/** Runs one action at a time, and says when it failed. */
function useAction() {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const run = async (action: (() => Promise<void>) | undefined) => {
    if (action === undefined || state === "busy") return;
    setState("busy");
    try {
      await action();
      setState("idle");
    } catch (error) {
      // The card says that nothing changed. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return { busy: state === "busy", failed: state === "failed", run };
}

interface BringBackProps {
  readonly name: string;
  /** The CV is approved, so only the changes the person kept go along. */
  readonly approved: boolean;
  readonly busy: boolean;
  readonly onConfirm: () => void;
}

function BringBack({ name, approved, busy, onConfirm }: BringBackProps) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  const dismissed = use(CommandDismissed);
  // The second press of a double click must not reach the employer's page.
  const close = (event: Event) => {
    dismissed?.(event);
    setAsked(false);
  };
  return (
    <>
      <Button
        size="small"
        kind="plain"
        icon={CornerUpLeft}
        pointing
        aria-haspopup="dialog"
        disabled={busy}
        onClick={() => setAsked(true)}
      >
        {t("fork.bringBack")}
      </Button>
      <ConfirmDialog
        open={asked}
        title={t("fork.bringTitle")}
        confirm={t("fork.bringConfirm")}
        confirmKind="main"
        cancel={t("commands.cancel")}
        onOpenChange={(open, event) => {
          if (!open) close(event);
        }}
        onConfirm={(event) => {
          close(event);
          onConfirm();
        }}
      >
        <CoversPage />
        <p>{t("fork.bringWhere", { name: isolated(name) })}</p>
        <p>{t("fork.bringStays")}</p>
        {approved ? null : <p>{t("fork.bringAll")}</p>}
      </ConfirmDialog>
    </>
  );
}

/** Says which fork the changes above came from. */
function Brought({ from }: { readonly from: string | undefined }) {
  const { t } = useTranslation();
  return (
    <p className="text-ink-muted">
      {from === undefined ? t("fork.broughtDeleted") : t("fork.brought", { name: isolated(from) })}
    </p>
  );
}

export function ForkCvRow({ fork, approved }: { fork: ForkCv; approved: boolean }) {
  const { t } = useTranslation();
  const actions = useRunActions()?.fork;
  const { busy, failed, run } = useAction();
  const { bringBack, brought, chooseAnother } = fork;
  return (
    <div data-part="fork-cv" className="flex flex-col gap-2 text-small">
      <hr className="mb-1 border-line" />
      {brought === undefined ? null : <Brought from={brought.from?.name} />}
      {bringBack?.refused === undefined ? null : (
        <p className="text-ink-muted">
          {whyNot(t, bringBack.refused, isolated(bringBack.to.name))}
        </p>
      )}
      <div className="-ms-2 flex flex-wrap gap-x-2 gap-y-1">
        {bringBack === undefined || bringBack.refused !== undefined ? null : (
          <BringBack
            name={bringBack.to.name}
            approved={approved}
            busy={busy}
            onConfirm={() => void run(actions?.bringBack)}
          />
        )}
        {chooseAnother ? (
          <Button
            size="small"
            kind="plain"
            icon={FileStack}
            disabled={busy}
            onClick={() => void run(actions?.chooseAnother)}
          >
            {t("fork.chooseAnother")}
          </Button>
        ) : null}
        {brought === undefined ? null : (
          <Button
            size="small"
            kind="plain"
            icon={Undo2}
            disabled={busy}
            onClick={() => void run(actions?.keepOwn)}
          >
            {t("fork.keepOwn")}
          </Button>
        )}
      </div>
      {failed ? (
        <p role="alert" className="text-danger">
          {t("fork.failed")}
        </p>
      ) : null}
    </div>
  );
}
