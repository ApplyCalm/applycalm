// What the card of a CV offers beside its approval, for applications kept for one job. A copy's CV
// goes back to the application it came from, or makes way for another. Where a CV came back to, the
// person can keep the one they had.
import { Button, ConfirmDialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { CornerUpLeft, FileStack, FileText } from "lucide-react";
import { use, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";
import type { BringBack, ForkCv } from "./fork-item.ts";
import { useRunActions } from "./run-actions.ts";
import { lastCard, OFF, useAction } from "./use-action.ts";

type Refusal = NonNullable<BringBack["refused"]>;

function whyNot(t: TFunction, reason: Refusal, name: string): string {
  const words: Record<Refusal, string> = {
    sent: t("fork.refusedSent", { name }),
    maybeSent: t("fork.refusedMaybe", { name }),
    archived: t("fork.refusedArchived", { name }),
    closed: t("fork.refusedClosed", { name }),
    working: t("fork.refusedWorking", { name }),
    form: t("fork.refusedForm", { name }),
  };
  return words[reason];
}

function Failed() {
  const { t } = useTranslation();
  return (
    <p role="alert" className="basis-full text-small text-danger">
      {t("fork.failed")}
    </p>
  );
}

interface AskProps {
  readonly name: string;
  /** A change is off, which goes along as one the person can turn off again there. */
  readonly someOff: boolean;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

function AskBringBack({ name, someOff, open, onClose, onConfirm }: AskProps) {
  const { t } = useTranslation();
  const dismissed = use(CommandDismissed);
  // The second press of a double click must not reach the employer's page.
  const close = (event: Event) => {
    dismissed?.(event);
    onClose();
  };
  return (
    <ConfirmDialog
      open={open}
      title={t("fork.bringTitle")}
      confirm={t("fork.bringConfirm")}
      confirmKind="main"
      cancel={t("commands.cancel")}
      onOpenChange={(next, event) => {
        if (!next) close(event);
      }}
      onConfirm={(event) => {
        close(event);
        onConfirm();
      }}
    >
      <CoversPage />
      <p>{t("fork.bringWhere", { name: isolated(name) })}</p>
      {someOff ? <p>{t("fork.bringAll")}</p> : null}
    </ConfirmDialog>
  );
}

/** Takes the CV of a copy back to the application it came from, or says why it can't now. */
export function BringBackRow({ to, refused, told, someOff }: BringBack & { someOff: boolean }) {
  const { t } = useTranslation();
  const why = useId();
  const actions = useRunActions()?.fork;
  const [asked, setAsked] = useState(false);
  const { busy, failed, run } = useAction(() => undefined);
  const reason = refused && whyNot(t, refused, isolated(to.name));
  const off = busy || reason !== undefined;
  return (
    <div data-part="fork-cv" className="flex flex-col gap-2 text-small">
      <hr className="mb-1 border-line" />
      {reason === undefined ? null : (
        <p id={why} className={told ? "sr-only" : "text-ink-muted text-pretty"}>
          {reason}
        </p>
      )}
      <div className="-ms-2 flex">
        <Button
          size="small"
          kind="plain"
          icon={CornerUpLeft}
          pointing
          aria-haspopup="dialog"
          aria-disabled={off}
          aria-describedby={reason === undefined ? undefined : why}
          title={reason}
          className={OFF}
          onClick={() => {
            if (!off) setAsked(true);
          }}
        >
          {t("fork.bringBack")}
        </Button>
      </div>
      <AskBringBack
        name={to.name}
        someOff={someOff}
        open={asked}
        onClose={() => setAsked(false)}
        onConfirm={() => void run(actions?.bringBack)}
      />
      {failed ? <Failed /> : null}
    </div>
  );
}

/** Beside the card's heading: a copy is for trying another CV, so the way there stands on top. */
export function ChooseAnother() {
  const { t } = useTranslation();
  const actions = useRunActions()?.fork;
  const { busy, failed, run } = useAction(() => lastCard("fit"));
  return (
    <>
      <Button
        size="small"
        icon={FileStack}
        aria-disabled={busy}
        className={OFF}
        onClick={() => void run(actions?.chooseAnother)}
      >
        {t("fork.chooseAnother")}
      </Button>
      {failed ? <Failed /> : null}
    </>
  );
}

/** Which copy the changes came from, over them, and the way back to the CV that was here. */
export function BroughtRow({ from }: NonNullable<ForkCv["brought"]>) {
  const { t } = useTranslation();
  const actions = useRunActions()?.fork;
  const { busy, failed, run } = useAction(() => lastCard("cv"));
  return (
    <div data-part="cv-brought" className="flex flex-col items-start gap-1 text-small">
      <p className="text-ink-muted text-pretty">
        {from === undefined
          ? t("fork.broughtDeleted")
          : t("fork.brought", { name: isolated(from.name) })}
      </p>
      <Button
        size="small"
        kind="plain"
        icon={FileText}
        aria-disabled={busy}
        className={`-ms-2 ${OFF}`}
        onClick={() => void run(actions?.keepOwn)}
      >
        {t("fork.keepOwn")}
      </Button>
      {failed ? <Failed /> : null}
    </div>
  );
}
