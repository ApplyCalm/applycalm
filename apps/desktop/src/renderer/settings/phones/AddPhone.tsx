import { Check, Copy } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog } from "@applycalm/ui";
import type { PairingShown } from "../../../shared/phones.ts";
import { clock } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { QrCode } from "./QrCode.tsx";

/** A press meant for the button the question came over must not allow a phone. */
const UNREAD_MS = 600;

type Shown<S extends PairingShown["state"]> = Extract<PairingShown, { state: S }>;

interface StepProps {
  /** The person's last press here did not work. */
  readonly failed: boolean;
  readonly focusAfter: RefObject<HTMLButtonElement | null>;
  readonly onNewCode: () => void;
  readonly onClose: () => void;
}

interface AddPhoneProps extends StepProps {
  readonly pairing: PairingShown;
  readonly ended: boolean;
  readonly onAnswer: (ask: number, allow: boolean) => void;
}

interface StepDialogProps extends StepProps {
  readonly title: string;
  readonly description: string;
  readonly footer: ReactNode;
  readonly focusFirst?: RefObject<HTMLButtonElement | null>;
  readonly children?: ReactNode;
}

function StepDialog({ title, description, footer, children, ...step }: StepDialogProps) {
  const { t } = useTranslation();
  // A code can end while the panel is open, so a screen reader hears the change.
  const said = <span role="status">{description}</span>;
  return (
    <Dialog
      open
      narrow
      title={title}
      description={said}
      footer={footer}
      {...(step.focusFirst === undefined ? {} : { focusFirst: step.focusFirst })}
      focusAfter={step.focusAfter}
      onClose={step.onClose}
    >
      {children}
      {step.failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.phones.failed")}
        </p>
      ) : null}
    </Dialog>
  );
}

/** The code's text, for a person who has to copy it themselves. */
function CodeText({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  return (
    <>
      <p role="alert" className="text-small text-danger">
        {t("settings.phones.copyFailed")}
      </p>
      <p
        dir="ltr"
        data-part="phone-code"
        className="rounded-control bg-sunken px-3 py-2 text-small wrap-anywhere select-all"
      >
        {text}
      </p>
    </>
  );
}

/**
 * The code as a picture the phone scans, and when it ends. Its text comes last, once a copy failed,
 * as a small window with large text cuts the end of this off until it is scrolled.
 */
function CodeToRead({
  code,
  copyFailed,
}: {
  readonly code: Shown<"code">;
  readonly copyFailed: boolean;
}) {
  const { t } = useTranslation();
  const time = clock(new Date(code.until), useLocale());
  return (
    <>
      <QrCode text={code.text} name={t("settings.phones.codePicture")} />
      <p className="text-small text-ink-muted">{t("settings.phones.codeEnds", { time })}</p>
      {copyFailed ? <CodeText text={code.text} /> : null}
    </>
  );
}

/** The code on show, which the person can copy too. */
function CodeStep({
  code,
  ended,
  ...step
}: StepProps & {
  readonly code: Shown<"code">;
  readonly ended: boolean;
}) {
  const { t } = useTranslation();
  const copies = useRef<HTMLButtonElement>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const onCopy = () =>
    void window.applycalm.copyText(code.text).then(
      () => setCopy("copied"),
      () => setCopy("failed"),
    );
  const act = ended ? (
    <Button kind="main" onClick={step.onNewCode}>
      {t("settings.phones.newCode")}
    </Button>
  ) : (
    <Button ref={copies} icon={copy === "copied" ? Check : Copy} onClick={onCopy}>
      {copy === "copied" ? t("pack.copied") : t("settings.phones.copyCode")}
    </Button>
  );
  return (
    <StepDialog
      {...step}
      focusFirst={copies}
      title={t("settings.phones.add")}
      description={ended ? t("settings.phones.codeEnded") : t("settings.phones.codeDescription")}
      footer={
        <>
          <Button onClick={step.onClose}>{t("settings.phones.close")}</Button>
          {act}
        </>
      }
    >
      {ended ? null : <CodeToRead code={code} copyFailed={copy === "failed"} />}
    </StepDialog>
  );
}

/** A phone asks to connect: the digits it shows too, and its name for itself. */
function AskStep({
  asks,
  onAnswer,
  ...step
}: StepProps & {
  readonly asks: Shown<"asking">;
  readonly onAnswer: AddPhoneProps["onAnswer"];
}) {
  const { t } = useTranslation();
  const [read, setRead] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setRead(true), UNREAD_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <StepDialog
      {...step}
      title={t("settings.phones.ask")}
      description={t("settings.phones.askDescription")}
      footer={
        <>
          <Button onClick={() => onAnswer(asks.ask, false)}>{t("settings.phones.refuse")}</Button>
          <Button kind="main" disabled={!read} onClick={() => onAnswer(asks.ask, true)}>
            {t("settings.phones.allow")}
          </Button>
        </>
      }
    >
      {/* Side by side, so a small window with large text still shows how to remove the phone. */}
      <dl className="flex flex-wrap gap-x-6 gap-y-3 rounded-control bg-sunken px-3 py-3">
        <div className="flex flex-col gap-1">
          <dt className="text-small text-ink-muted">{t("settings.phones.digits")}</dt>
          <dd className="text-title font-medium">
            <bdi dir="ltr" data-part="phone-digits" className="tabular-nums">
              {asks.digits.slice(0, 3)}
              <span className="ms-2">{asks.digits.slice(3)}</span>
            </bdi>
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-small text-ink-muted">{t("settings.phones.phoneName")}</dt>
          {/* The digits' line height, so both stand on one line. */}
          <dd className="text-title wrap-anywhere">
            <bdi className="text-body">{asks.name}</bdi>
          </dd>
        </div>
      </dl>
      <p className="text-small text-ink-muted">{t("settings.phones.askCan")}</p>
      <p className="text-small text-ink-muted">{t("settings.phones.askLasts")}</p>
    </StepDialog>
  );
}

function GoneStep(step: StepProps) {
  const { t } = useTranslation();
  return (
    <StepDialog
      {...step}
      title={t("settings.phones.gone")}
      description={t("settings.phones.goneDescription")}
      footer={
        <>
          <Button onClick={step.onClose}>{t("settings.phones.close")}</Button>
          <Button kind="main" onClick={step.onNewCode}>
            {t("settings.phones.newCode")}
          </Button>
        </>
      }
    />
  );
}

/** Adding a phone: the code on show, the phone that asks, or one that left as it asked. */
export function AddPhone({ pairing, ended, onAnswer, ...step }: AddPhoneProps) {
  if (pairing.state === "code")
    return <CodeStep key={pairing.text} code={pairing} ended={ended} {...step} />;
  if (pairing.state === "asking") return <AskStep asks={pairing} onAnswer={onAnswer} {...step} />;
  return <GoneStep {...step} />;
}
