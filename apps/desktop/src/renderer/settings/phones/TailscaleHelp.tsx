// What to do in each step of the guide to Tailscale. The step the person is at also says whom it
// waits for, and its button is the filled one.
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { Button, ChoiceGroup } from "@applycalm/ui";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { count, either, isolated, listed } from "../../format.ts";
import { useLanguage, useLocale } from "../../i18n.ts";
import { systemHere } from "../background-words.ts";
import { Code, useCopy } from "../outside/ConnectRows.tsx";
import { AccessNote, isServed } from "./AccessNote.tsx";
import { awakeWords } from "./awake-words.ts";
import { QrCode } from "./QrCode.tsx";
import { buttonLook, StepButton, Waits } from "./TailscaleStep.tsx";
import { atHome, canTry, GUIDE_STEPS, keepsAddress, stopsNow } from "./tailscale-steps.ts";

const SIGN_IN_COMMAND = "sudo tailscale up";
/** Tailscale has no window on Linux, and is turned on by a line there. */
const onLinux = () => systemHere() === "other";

export interface HelpProps {
  readonly view: PhonesView;
  /** The person is at this step. */
  readonly current: boolean;
  readonly actions: Pick<
    PhonesBridge,
    "openTailscalePage" | "turnPhoneAccess" | "otherPhonePort" | "showPhoneCode"
  >;
}

interface CopiedLineProps {
  readonly text: string;
  /** What its button says. */
  readonly words: string;
  readonly part: string;
  /** The button is the one this step is about. */
  readonly main?: boolean;
}

/** A line the person takes to another program, with the button that copies it. */
function CopiedLine({ text, words, part, main = false }: CopiedLineProps) {
  const { button, failed } = useCopy({ text, words, ...buttonLook(main) });
  return (
    <>
      <div className="max-w-prose text-ink">
        <Code command part={part}>
          {text}
        </Code>
      </div>
      {button}
      {failed}
    </>
  );
}

/** Opens the download page, and gives its address where no browser opened. */
function DownloadPage({ current, actions }: Pick<HelpProps, "current" | "actions">) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const press = () =>
    void actions.openTailscalePage().then(
      (opened) => setFailed(!opened),
      (error: unknown) => {
        window.reportError(error);
        setFailed(true);
      },
    );
  return (
    <>
      <Button {...buttonLook(current)} icon={ExternalLink} onClick={press}>
        {t("settings.phones.guide.computer.page")}
      </Button>
      {failed ? (
        <>
          <p role="alert" className="text-danger">
            {t("settings.phones.guide.computer.notOpened")}
          </p>
          <CopiedLine
            text={TAILSCALE_PAGES.computer}
            words={t("settings.outside.copyAddress")}
            part="tailscale-page"
          />
        </>
      ) : null}
    </>
  );
}

/** The line that signs in on Linux, and turns Tailscale on again there. */
function SignInLine({ main = false }: Pick<CopiedLineProps, "main">) {
  const { t } = useTranslation();
  return (
    <CopiedLine
      text={SIGN_IN_COMMAND}
      words={t("settings.providers.copyCommand")}
      part="tailscale-sign-in"
      main={main}
    />
  );
}

function ComputerWaits() {
  const { t } = useTranslation();
  const late = onLinux()
    ? t("settings.phones.guide.computer.lateLinux")
    : t("settings.phones.guide.computer.late");
  return <Waits lines={[t("settings.phones.guide.computer.waits")]} late={late} />;
}

/** That Tailscale was on here and is off now, and how it is turned on. */
export function useOffWords(): string {
  const { t } = useTranslation();
  return onLinux() ? t("settings.phones.guide.offLinux") : t("settings.phones.guide.off");
}

/** What goes under those words. */
export const OffHelp = () => (
  <>
    {onLinux() ? <SignInLine main /> : null}
    <ComputerWaits />
  </>
);

export function ComputerHelp({ view, current, actions }: HelpProps) {
  const { t } = useTranslation();
  const linux = onLinux();
  const off = useOffWords();
  // A phone that keeps the address shows that Tailscale was on here.
  if (current && keepsAddress(view.phones))
    return (
      <>
        <p>{off}</p>
        <OffHelp />
      </>
    );
  return (
    <>
      <p>
        {linux
          ? t("settings.phones.guide.computer.helpLinux")
          : t("settings.phones.guide.computer.help")}
      </p>
      <DownloadPage current={current} actions={actions} />
      <p>
        {linux
          ? t("settings.phones.guide.computer.signInLinux")
          : t("settings.phones.guide.computer.signIn")}
      </p>
      {linux ? <SignInLine /> : null}
      <p>{t("settings.phones.guide.computer.remember")}</p>
      {current ? <ComputerWaits /> : null}
    </>
  );
}

/** What keeps the phones from this computer, with the button that helps, or what may yet. */
export function InTheWay({
  view,
  actions,
  main,
}: Pick<HelpProps, "view" | "actions"> & {
  /** No other button of this step is the filled one. */
  readonly main: boolean;
}) {
  const { t } = useTranslation();
  const { access, away, phones } = view;
  if (stopsNow(view) !== "accessOff")
    return (
      <AccessNote
        access={access}
        served={isServed(away)}
        connected={phones.some(({ here }) => here)}
        otherPort={
          <StepButton main={main} action={actions.otherPhonePort}>
            {t("settings.phones.otherPort")}
          </StepButton>
        }
      />
    );
  return (
    <>
      <p>{t("settings.phones.guide.home.accessOff")}</p>
      <StepButton main={main} action={() => actions.turnPhoneAccess(true)}>
        {t("settings.phones.guide.home.turnOn")}
      </StepButton>
      <p>{awakeWords(t, systemHere())}</p>
    </>
  );
}

/** The phones this step still waits for. One that is here needs no look at the network. */
function HomeWaits({ phones }: Pick<PhonesView, "phones">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const step = count(GUIDE_STEPS.indexOf("phone") + 1, useLocale());
  const { saving, awaited } = atHome(phones);
  const names = either(awaited.map(isolated), language);
  return (
    <>
      <Waits
        lines={saving.map((name) =>
          t("settings.phones.guide.home.saves", { phone: isolated(name) }),
        )}
        late={t("settings.phones.guide.home.savesLate", { step })}
      />
      <Waits
        lines={
          awaited.length === 0 ? [] : [t("settings.phones.guide.home.waits", { phones: names })]
        }
        late={t("settings.phones.guide.home.late")}
      />
    </>
  );
}

export function HomeHelp({ view, current, actions }: HelpProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (stopsNow(view) === "accessOff") return <InTheWay {...{ view, actions }} main={current} />;
  const on = view.access.state === "on";
  const { addAgain } = atHome(view.phones);
  const phones = listed(addAgain.map(isolated), language);
  const none = view.phones.length === 0;
  const adds = on && (none || addAgain.length > 0);
  // One that was added already can be a computer, or a phone that nobody uses any more.
  const added =
    addAgain.length === 0
      ? t("settings.phones.guide.home.another")
      : t("settings.phones.guide.home.addAgain", { phones });
  const adding = on ? (
    <>
      <p className="wrap-anywhere">{none ? t("settings.phones.guide.home.noPhone") : added}</p>
      <StepButton main={current && adds} action={actions.showPhoneCode}>
        {t("settings.phones.guide.home.add")}
      </StepButton>
    </>
  ) : null;
  return (
    <>
      <p>{t("settings.phones.guide.home.help")}</p>
      {adds ? adding : null}
      <InTheWay {...{ view, actions }} main={current && !adds} />
      {adds ? null : adding}
      {current && on ? <HomeWaits phones={view.phones} /> : null}
    </>
  );
}

type PhoneKind = Exclude<keyof typeof TAILSCALE_PAGES, "computer">;

/** The store's page as a code, as the phone is another device. */
function StoreCode({
  kind,
  store,
  onKind,
}: {
  readonly kind: PhoneKind;
  readonly store: string;
  readonly onKind: (kind: PhoneKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex w-40 flex-col gap-3">
      <ChoiceGroup<PhoneKind>
        hideLabel
        fill
        label={t("settings.phones.guide.phone.kind")}
        value={kind}
        choices={[
          { value: "iPhone", label: t("settings.phones.guide.phone.iPhone") },
          { value: "android", label: t("settings.phones.guide.phone.android") },
        ]}
        onChange={onKind}
      />
      <QrCode
        small
        text={TAILSCALE_PAGES[kind]}
        name={t("settings.phones.guide.phone.picture", { store })}
      />
    </div>
  );
}

export function PhoneHelp({ view, current, actions }: HelpProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const phones = either(canTry(view).map(isolated), useLanguage());
  const [kind, setKind] = useState<PhoneKind>("iPhone");
  const store =
    kind === "iPhone"
      ? t("settings.phones.guide.phone.appStore")
      : t("settings.phones.guide.phone.playStore");
  const first = count(GUIDE_STEPS.indexOf("computer") + 1, locale);
  const waits = phones === "" ? [] : [t("settings.phones.guide.phone.waits", { phones })];
  return (
    <div className="flex w-full flex-wrap items-start gap-x-8 gap-y-3">
      <div className="flex min-w-64 flex-1 flex-col items-start gap-2">
        {current && stopsNow(view) !== undefined ? <InTheWay {...{ view, actions }} main /> : null}
        <p>{t("settings.phones.guide.phone.scan", { store })}</p>
        <p>{t("settings.phones.guide.phone.vpn")}</p>
        <p>{t("settings.phones.guide.phone.account")}</p>
        <p>{t("settings.phones.guide.phone.try")}</p>
        {current ? <p>{t("settings.phones.guide.phone.stuck")}</p> : null}
        <p>{t("settings.phones.guide.phone.computer", { step: first })}</p>
        {current ? <Waits lines={waits} /> : null}
      </div>
      <StoreCode kind={kind} store={store} onKind={setKind} />
    </div>
  );
}
