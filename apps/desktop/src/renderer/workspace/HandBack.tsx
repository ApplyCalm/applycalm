// The same Hand back is in the toolbar or in the empty page. The person keeps the tab until
// they choose to continue. A second click on Take control must never give it back.
import type { HandBackChoice, HandBackResult } from "@applycalm/core/phone-link/live-tab";
import { Button, Dialog } from "@applycalm/ui";
import { use, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";

interface HandBackProps {
  readonly application: string;
  readonly small?: boolean;
  readonly onTrouble: () => void;
}

type Answer = HandBackChoice["answer"];

export function HandBack({ application, small, onTrouble }: HandBackProps) {
  const { t } = useTranslation();
  const dismissed = use(CommandDismissed);
  const [result, setResult] = useState<HandBackResult>();
  const [waiting, setWaiting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const send = async (choice?: HandBackChoice) => {
    setWaiting(true);
    try {
      setResult(await window.applycalm.handBack(choice ? { application, choice } : application));
    } catch (error) {
      console.error(error);
      setResult(undefined);
      onTrouble();
    } finally {
      setWaiting(false);
    }
  };
  const answer = (what: Answer, event: Event) => {
    if (waiting) return;
    dismissed?.(event);
    if (typeof result === "object") void send({ question: result.question, answer: what });
    else setResult(undefined);
  };
  const close = (event: Event) => answer("cancel", event);
  return (
    <>
      <Button
        ref={button}
        size={small ? "small" : "usual"}
        aria-busy={waiting}
        aria-disabled={waiting}
        onClick={(event) => {
          if (!waiting && event.detail < 2) void send();
        }}
      >
        {t("browser.handBack")}
      </Button>
      <Dialog
        open={result !== undefined}
        narrow
        title={result === "changed" ? t("browser.formChanged") : t("browser.didItArrive")}
        description={result === "changed" ? undefined : t("browser.beforeFilling")}
        onClose={close}
        focusAfter={button}
        focusFirst={cancel}
        footer={<Choices {...{ cancel, answer, waiting }} changed={result === "changed"} />}
      >
        <CoversPage />
      </Dialog>
    </>
  );
}

interface ChoicesProps {
  readonly cancel: React.RefObject<HTMLButtonElement | null>;
  readonly answer: (what: Answer, event: Event) => void;
  readonly waiting: boolean;
  readonly changed: boolean;
}

/** The answers to whether a form arrived, before the agent goes on with its page. */
export function Choices({ cancel, answer, waiting, changed }: ChoicesProps) {
  const { t } = useTranslation();
  return (
    <>
      <Button
        ref={cancel}
        aria-disabled={waiting}
        onClick={(event) => answer("cancel", event.nativeEvent)}
      >
        {changed ? t("browser.profileDismiss") : t("commands.cancel")}
      </Button>
      {changed ? null : (
        <>
          <Button disabled={waiting} onClick={(event) => answer("applied", event.nativeEvent)}>
            {t("browser.itArrived")}
          </Button>
          <Button disabled={waiting} onClick={(event) => answer("fill", event.nativeEvent)}>
            {t("browser.continueFilling")}
          </Button>
        </>
      )}
    </>
  );
}
