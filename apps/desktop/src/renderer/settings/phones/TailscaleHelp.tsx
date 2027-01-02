// What to do in each step of the guide to Tailscale. The step the person is at also says whom it
// waits for, and its button is the filled one.
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { Button, ChoiceGroup } from "@applycalm/ui";
import { ExternalLink } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { count, either, isolated } from "../../format.ts";
import { useLanguage, useLocale } from "../../i18n.ts";
import { systemHere } from "../background-words.ts";
import { Code, useCopy } from "../outside/ConnectRows.tsx";
import { AccessNote, isServed } from "./AccessNote.tsx";
import { awakeWords } from "./awake-words.ts";
import { QrCode } from "./QrCode.tsx";
import { Waits } from "./TailscaleStep.tsx";
import {
  GUIDE_STEPS,
  type GuideStep,
  keepsAddress,
  stopsNow,
  waitsFor,
} from "./tailscale-steps.ts";

const SIGN_IN_COMMAND = "sudo tailscale up";

export interface HelpProps {
  readonly view: PhonesView;
  /** The person is at this step. */
  readonly current: boolean;
  readonly actions: Pick<
    PhonesBridge,
    "openTailscalePage" | "turnPhoneAccess" | "otherPhonePort" | "showPhoneCode"
  >;
  readonly run: (action: Promise<void>) => void;
  /** Says that the person's last press in this step did not work. */
  readonly failed: ReactNode;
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
      <Button size="small" kind={current ? "main" : "quiet"} icon={ExternalLink} onClick={press}>
        {t("settings.phones.guide.computer.page")}
      </Button>
      {failed ? (
        <div role="alert" className="flex flex-wrap gap-x-2 text-danger">
          <p>{t("settings.phones.guide.computer.notOpened")}</p>
          <p dir="ltr" className="select-all">
            {TAILSCALE_PAGES.computer}
          </p>
        </div>
      ) : null}
    </>
  );
}

/** The line that signs in on Linux, where Tailscale has no window to do it in. */
function SignInCommand() {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: SIGN_IN_COMMAND,
    words: t("settings.providers.copyCommand"),
  });
  return (
    <>
      <Code command part="tailscale-sign-in">
        {SIGN_IN_COMMAND}
      </Code>
      {button}
      {failed}
    </>
  );
}

export function ComputerHelp({ view, current, actions }: HelpProps) {
  const { t } = useTranslation();
  const linux = systemHere() === "other";
  const waits = current ? (
    <Waits late={t("settings.phones.guide.computer.late")}>
      {t("settings.phones.guide.computer.waits")}
    </Waits>
  ) : null;
  // A phone that keeps the address shows that Tailscale was on here.
  if (current && keepsAddress(view.phones))
    return (
      <>
        <p>{t("settings.phones.guide.off")}</p>
        {waits}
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
      {linux ? <SignInCommand /> : null}
      <p>{t("settings.phones.guide.computer.remember")}</p>
      {waits}
    </>
  );
}

/** What keeps the phones from this computer, with the button that helps, or what may yet. */
export function InTheWay({ view, current, actions, run, failed }: HelpProps) {
  const { t } = useTranslation();
  const { access, away, phones } = view;
  if (stopsNow(view) !== "accessOff")
    return (
      <>
        <AccessNote
          access={access}
          served={isServed(away)}
          connected={phones.some(({ here }) => here)}
          onOtherPort={() => run(actions.otherPhonePort())}
        />
        {failed}
      </>
    );
  return (
    <>
      <p>{t("settings.phones.guide.home.accessOff")}</p>
      <Button
        size="small"
        kind={current ? "main" : "quiet"}
        onClick={() => run(actions.turnPhoneAccess(true))}
      >
        {t("settings.phones.guide.home.turnOn")}
      </Button>
      {failed}
      <p>{awakeWords(t, systemHere())}</p>
    </>
  );
}

/** The phones that can do `step`, each of which is enough, such as "A or B". */
function useWaited(step: Exclude<GuideStep, "computer">, { phones }: PhonesView): string {
  return either(waitsFor(step, phones).map(isolated), useLanguage());
}

export function HomeHelp(props: HelpProps) {
  const { view, current, actions, run } = props;
  const { t } = useTranslation();
  const phones = useWaited("home", view);
  if (stopsNow(view) === "accessOff") return <InTheWay {...props} />;
  const on = view.access.state === "on";
  const none = view.phones.length === 0;
  return (
    <>
      <p>{t("settings.phones.guide.home.help")}</p>
      {on && none ? (
        <>
          <p>{t("settings.phones.guide.home.noPhone")}</p>
          <Button
            size="small"
            kind={current ? "main" : "quiet"}
            onClick={() => run(actions.showPhoneCode())}
          >
            {t("settings.phones.guide.home.add")}
          </Button>
        </>
      ) : null}
      <InTheWay {...props} />
      {current && on && !none ? (
        <Waits late={t("settings.phones.guide.home.late")}>
          {t("settings.phones.guide.home.waits", { phones })}
        </Waits>
      ) : null}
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

export function PhoneHelp(props: HelpProps) {
  const { view, current } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const phones = useWaited("phone", view);
  const [kind, setKind] = useState<PhoneKind>("iPhone");
  const store =
    kind === "iPhone"
      ? t("settings.phones.guide.phone.appStore")
      : t("settings.phones.guide.phone.playStore");
  const first = count(GUIDE_STEPS.indexOf("computer") + 1, locale);
  return (
    <div className="flex w-full flex-wrap items-start gap-x-8 gap-y-3">
      <div className="flex min-w-64 flex-1 flex-col items-start gap-2">
        {current && stopsNow(view) !== undefined ? <InTheWay {...props} /> : null}
        <p>{t("settings.phones.guide.phone.scan", { store })}</p>
        <p>{t("settings.phones.guide.phone.vpn")}</p>
        <p>{t("settings.phones.guide.phone.account")}</p>
        <p>{t("settings.phones.guide.phone.try")}</p>
        {current ? (
          <>
            <Waits>{t("settings.phones.guide.phone.waits", { phones })}</Waits>
            <p>{t("settings.phones.guide.phone.stuck")}</p>
          </>
        ) : null}
        <p>{t("settings.phones.guide.phone.computer", { step: first })}</p>
      </div>
      <StoreCode kind={kind} store={store} onKind={setKind} />
    </div>
  );
}
