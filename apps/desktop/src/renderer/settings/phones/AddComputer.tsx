// Adding the other computer whose applications this one opens: its code, the six digits both show,
// and what went wrong. It is the phone's side of AddPhone.tsx.
import { Button, Icon, TextField } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { Info, LoaderCircle } from "lucide-react";
import { type RefObject, type SubmitEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OtherComputer, PairStart } from "../../../shared/other-computer.ts";
import { OTHER_ROUTE } from "../../other/other-route.ts";
import { nameIn } from "../../other/other-words.ts";
import { PageLink } from "../../workspace/PageLink.tsx";
import { SixDigits, StepDialog } from "./StepDialog.tsx";

/** As long as the longest code. */
const MOST = 4000;

interface StepProps {
  readonly focusAfter: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}

/** The code the other computer shows, which the person pastes here. */
function CodeStep({ onClose, ...step }: StepProps) {
  const { t } = useTranslation();
  const form = useId();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState<Exclude<PairStart, "started"> | "failed">();
  const ready = text.trim() !== "" && !sending;
  const send = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    setWrong(undefined);
    setSending(true);
    const start = await window.applycalm.pairComputer(text).catch(() => "failed" as const);
    // Once it started, the next step comes in place of this one.
    if (start === "started") return;
    setSending(false);
    setWrong(start);
  };
  const why = {
    notCode: t("settings.computer.notCode"),
    own: t("settings.computer.own"),
    failed: t("settings.phones.failed"),
  };
  return (
    <StepDialog
      {...step}
      onClose={onClose}
      title={t("other.add")}
      description={t("settings.computer.where")}
      footer={
        <>
          <Button onClick={onClose}>{t("commands.cancel")}</Button>
          <Button type="submit" form={form} kind="main" disabled={!ready}>
            {t("settings.computer.connect")}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={(event) => void send(event)}>
        <TextField
          focused
          label={t("settings.computer.code")}
          defaultValue=""
          error={wrong === undefined ? undefined : why[wrong]}
          maxLength={MOST}
          onChange={setText}
        />
      </form>
    </StepDialog>
  );
}

/** The other computer is called, and then asks whether to allow this one. */
function WaitStep({ digits, ...step }: StepProps & { readonly digits: string | undefined }) {
  const { t } = useTranslation();
  const asks = digits !== undefined;
  return (
    <StepDialog
      {...step}
      title={asks ? t("settings.computer.allow") : t("settings.computer.calling")}
      description={asks ? t("settings.computer.allowHelp") : t("settings.computer.callingHelp")}
      footer={<Button onClick={step.onClose}>{t("commands.cancel")}</Button>}
    >
      {asks ? (
        <>
          <p className="rounded-control bg-sunken px-3 py-3 text-title font-medium">
            <SixDigits digits={digits} />
          </p>
          <p className="flex items-center gap-2 text-small text-ink-muted">
            {t("settings.computer.waiting")}
            <Icon
              icon={LoaderCircle}
              className="animate-spin text-link motion-reduce:animate-none"
            />
          </p>
        </>
      ) : (
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      )}
    </StepDialog>
  );
}

type Why = Extract<OtherComputer, { state: "pairingFailed" }>["why"];

function failureWords(t: TFunction, why: Why): readonly [title: string, help: string] {
  const words: Record<Why, readonly [string, string]> = {
    unreachable: [
      t("settings.computer.failed.unreachable"),
      t("settings.computer.failed.unreachableHelp"),
    ],
    wrongComputer: [
      t("settings.computer.failed.wrongComputer"),
      t("settings.computer.failed.wrongComputerHelp"),
    ],
    codeRefused: [
      t("settings.computer.failed.codeRefused"),
      t("settings.computer.failed.codeRefusedHelp"),
    ],
    refused: [t("settings.computer.failed.refused"), t("settings.computer.failed.refusedHelp")],
    lost: [t("settings.computer.failed.lost"), t("settings.computer.failed.lostHelp")],
    notSaved: [t("settings.computer.failed.notSaved"), t("settings.computer.failed.notSavedHelp")],
    updatePhone: [
      t("settings.computer.failed.updatePhone"),
      t("settings.computer.failed.updatePhoneHelp"),
    ],
    updateComputer: [
      t("settings.computer.failed.updateComputer"),
      t("settings.computer.failed.updateComputerHelp"),
    ],
  };
  return words[why];
}

function FailedStep({ why, onNewCode, ...step }: FailedProps) {
  const { t } = useTranslation();
  const [title, help] = failureWords(t, why);
  // Nothing used the code yet, so the same one still works.
  const again = why === "unreachable";
  return (
    <StepDialog
      {...step}
      title={title}
      description={help}
      footer={
        <>
          <Button onClick={step.onClose}>{t("settings.phones.close")}</Button>
          {why === "updatePhone" ? (
            <PageLink icon={Info} size="usual" to="settings/about" words={t("other.openAbout")} />
          ) : null}
          <Button kind={again ? "quiet" : "main"} onClick={onNewCode}>
            {t("settings.computer.newCode")}
          </Button>
          {again ? (
            <Button kind="main" onClick={() => void window.applycalm.callComputerAgain()}>
              {t("run.tryAgain")}
            </Button>
          ) : null}
        </>
      }
    />
  );
}

interface FailedProps extends StepProps {
  readonly why: Why;
  readonly onNewCode: () => void;
}

function DoneStep({ view, ...step }: StepProps & { readonly view: OtherComputer }) {
  const { t } = useTranslation();
  return (
    <StepDialog
      {...step}
      title={t("settings.computer.done", { computer: nameIn(t, view) })}
      description={t("settings.computer.doneHelp")}
      footer={
        <>
          <Button onClick={step.onClose}>{t("settings.phones.close")}</Button>
          <PageLink kind="main" size="usual" to={OTHER_ROUTE} words={t("settings.computer.open")} />
        </>
      }
    />
  );
}

interface AddComputerProps extends StepProps {
  readonly view: OtherComputer;
  readonly onNewCode: () => void;
}

/** Each step is a dialog of its own, so its title is read aloud as it comes. */
export function AddComputer({ view, onNewCode, ...step }: AddComputerProps) {
  if (view.state === "pairing")
    return <WaitStep key={view.digits ?? "calling"} digits={view.digits} {...step} />;
  if (view.state === "pairingFailed")
    return <FailedStep why={view.why} onNewCode={onNewCode} {...step} />;
  if (view.state === "paired") return <DoneStep view={view} {...step} />;
  return <CodeStep {...step} />;
}
