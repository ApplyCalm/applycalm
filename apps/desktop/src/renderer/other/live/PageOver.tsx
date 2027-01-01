// What stands over the page until the person answers it: the page's own message first, as the page
// waits for that, then whether a form arrived, then the form that waits for Send it.
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { Box, PageShown } from "@applycalm/core/phone-side/live/page-shown";
import type { HeldForm } from "@applycalm/core/phone-side/waits";
import { Button, Dialog } from "@applycalm/ui";
import { Send } from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Choices } from "../../workspace/HandBack.tsx";
import { LANDED_MS } from "../../workspace/stop-phase.ts";
import { useHeld } from "../held.ts";
import { heldOn } from "./keys.ts";

interface OverProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  readonly computer: string;
  /** The form of this page the person asked to send. */
  readonly form: HeldForm | undefined;
  /** The person sent that form, or left it. */
  readonly onForm: () => void;
  /** What takes the focus once nothing stands over the page. */
  readonly stage: RefObject<HTMLElement | null>;
}

interface MessageProps {
  readonly box: Box | undefined;
  /** Whether the answer is on its way. */
  readonly answering: boolean;
  readonly onAnswer: (ok: boolean) => void;
  readonly stage: OverProps["stage"];
}

/** Enter that is still down from the page would else press the button that took the focus. */
const onKeyDown = (event: KeyboardEvent) => {
  if (heldOn(event)) event.preventDefault();
};

/** The page's own message, whose words are the site's and not the app's. A site can stand in the
 * page of another, so it names the one the other computer says, or none. */
function PageMessage({ box, answering, onAnswer, stage }: MessageProps) {
  const { t } = useTranslation();
  // Cancel where there is one, as the other answer can send the form.
  const first = useRef<HTMLButtonElement>(null);
  // It opens over the page whenever that says so, and what is pressed just then was for the page.
  const stands = useHeld(box !== undefined, LANDED_MS, box?.id);
  useEffect(() => {
    if (stands) first.current?.focus();
  }, [stands]);
  const site = box?.site;
  const off = answering || !stands;
  const asks = box?.kind === "confirm";
  return (
    <Dialog
      open={box !== undefined}
      narrow
      title={site === undefined ? t("other.page.messageHere") : t("other.page.message", { site })}
      onClose={() => off || onAnswer(box?.kind === "alert")}
      focusAfter={stage}
      footer={
        <>
          {asks ? (
            <Button ref={first} disabled={off} onClick={() => onAnswer(false)} {...{ onKeyDown }}>
              {t("commands.cancel")}
            </Button>
          ) : null}
          <Button
            ref={asks ? undefined : first}
            disabled={off}
            onClick={() => onAnswer(true)}
            {...{ onKeyDown }}
          >
            {t("other.page.ok")}
          </Button>
        </>
      }
    >
      <p dir="auto" className="text-body wrap-anywhere whitespace-pre-wrap">
        {box?.message}
      </p>
    </Dialog>
  );
}

interface QuestionProps {
  readonly page: LivePage;
  readonly question: string | undefined;
  readonly stage: OverProps["stage"];
}

/** Whether the form arrived, which the person says before the agent goes on with its page. */
function HandBackQuestion({ page, question, stage }: QuestionProps) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={question !== undefined}
      narrow
      title={t("browser.didItArrive")}
      description={t("browser.beforeFilling")}
      onClose={() => void page.answerHandBack("cancel", question)}
      focusAfter={stage}
      focusFirst={cancel}
      footer={
        <Choices
          cancel={cancel}
          changed={false}
          waiting={false}
          answer={(what) => void page.answerHandBack(what, question)}
        />
      }
    >
      {null}
    </Dialog>
  );
}

/** The form ApplyCalm held there, and the person's own Send it. */
function SendForm({ page, form, onForm, stage, computer }: Omit<OverProps, "shown">) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  const ready = form?.ready === true;
  return (
    <Dialog
      open={form !== undefined}
      narrow
      title={t("other.page.heldTitle", { site: form?.site ?? "" })}
      onClose={onForm}
      focusAfter={stage}
      focusFirst={cancel}
      footer={
        <>
          <Button ref={cancel} onClick={onForm}>
            {t("commands.cancel")}
          </Button>
          <Button
            kind="main"
            icon={Send}
            pointing
            disabled={!ready}
            onClick={({ detail }) => {
              if (form === undefined || detail > 1) return;
              onForm();
              void page.sendsForm(form.form);
            }}
          >
            {t("feed.sendIt")}
          </Button>
        </>
      }
    >
      <p className="text-body text-pretty">{t("other.page.heldBody")}</p>
      <p className="text-body text-pretty">{t("other.page.heldWhole", { computer })}</p>
      {ready ? null : <p className="text-body text-pretty">{t("feed.heldWaits")}</p>}
    </Dialog>
  );
}

export function PageOver({ shown, form, ...props }: OverProps) {
  const { box, yours, answering, question, list } = shown;
  const mine = yours ? box : undefined;
  const asked = yours && box === undefined && list === undefined ? question : undefined;
  const { page, stage } = props;
  return (
    <>
      <PageMessage
        box={mine}
        answering={answering}
        onAnswer={(ok) => page.answers(ok)}
        stage={stage}
      />
      <HandBackQuestion question={asked} {...{ page, stage }} />
      <SendForm {...props} form={mine === undefined && asked === undefined ? form : undefined} />
    </>
  );
}
