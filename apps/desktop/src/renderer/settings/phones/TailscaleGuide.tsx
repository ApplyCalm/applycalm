// The guide to Tailscale for a person who has never heard of it. Every step stands open with its own
// button until the app sees that it is done. ApplyCalm opens Tailscale's page and no more: it
// installs nothing, runs none of its commands and asks Tailscale nothing (ARCHITECTURE §8).
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { Button, ChoiceGroup, Dialog, Icon } from "@applycalm/ui";
import { Check, Circle, CircleCheck, ExternalLink } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Phone, PhonesBridge, PhonesView } from "../../../shared/phones.ts";
import { count, isolated } from "../../format.ts";
import { Turning } from "../../find/Turning.tsx";
import { useLocale } from "../../i18n.ts";
import { systemHere } from "../background-words.ts";
import { QrCode } from "./QrCode.tsx";
import {
  GUIDE_STEPS,
  type GuideStep,
  hasAddress,
  hasCome,
  homeStep,
  serverLine,
  stepsDone,
} from "./tailscale-steps.ts";

/** How often the guide looks again while it is open, as nothing tells the app of Tailscale. */
const LOOK_MS = 3000;
const SIGN_IN_COMMAND = "sudo tailscale up";

interface StepProps {
  readonly step: GuideStep;
  readonly done: boolean;
  /** What the person does, which goes once it is done. */
  readonly children: ReactNode;
  /** How each phone stands, which stays. */
  readonly stands?: ReactNode;
}

const numberOf = (step: GuideStep) => GUIDE_STEPS.indexOf(step) + 1;

/** One step: its number, or a tick once it is done, its name and what to do. */
function Step({ step, done, children, stands }: StepProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const titles: Record<GuideStep, string> = {
    computer: t("settings.phones.guide.computer.title"),
    signIn: t("settings.phones.guide.signIn.title"),
    phone: t("settings.phones.guide.phone.title"),
    home: t("settings.phones.guide.home.title"),
    outside: t("settings.phones.guide.outside.title"),
  };
  return (
    <li data-step={step} data-done={done ? "" : undefined} className="flex items-start gap-3">
      <div className="grid size-6 shrink-0 place-items-center rounded-full bg-lit text-small text-ink tabular-nums">
        {done ? (
          <>
            <Icon icon={Check} className="text-success" />
            <span className="sr-only">{t("settings.phones.guide.stepDone")}</span>
          </>
        ) : (
          count(numberOf(step), locale)
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <h3 className="text-body font-medium text-ink">{titles[step]}</h3>
        {done ? null : (
          <div className="flex flex-col items-start gap-2 text-small text-pretty text-ink-muted">
            {children}
          </div>
        )}
        {stands}
      </div>
    </li>
  );
}

/** Opens the download page, and gives its address where no browser opened. */
function DownloadPage({ open }: { readonly open: PhonesBridge["openTailscalePage"] }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const press = () =>
    void open().then(
      (opened) => setFailed(!opened),
      (error: unknown) => {
        window.reportError(error);
        setFailed(true);
      },
    );
  return (
    <>
      <Button size="small" icon={ExternalLink} onClick={press}>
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

function SignInHelp() {
  const { t } = useTranslation();
  return (
    <>
      <p>
        {systemHere() === "other"
          ? t("settings.phones.guide.signIn.helpLinux", { command: isolated(SIGN_IN_COMMAND) })
          : t("settings.phones.guide.signIn.help")}
      </p>
      <p className="flex items-center gap-2">
        <Turning />
        {t("settings.phones.guide.signIn.looking")}
      </p>
    </>
  );
}

type PhoneKind = Exclude<keyof typeof TAILSCALE_PAGES, "computer">;

/** The store's page as a code beside what to do there, as the phone is another device. */
function PhoneHelp() {
  const { t } = useTranslation();
  const locale = useLocale();
  const [kind, setKind] = useState<PhoneKind>("iPhone");
  const store =
    kind === "iPhone"
      ? t("settings.phones.guide.phone.appStore")
      : t("settings.phones.guide.phone.playStore");
  const step = (of: GuideStep) => count(numberOf(of), locale);
  return (
    <div className="flex w-full flex-wrap items-start gap-x-8 gap-y-3">
      <div className="flex min-w-64 flex-1 flex-col gap-2">
        <p>{t("settings.phones.guide.phone.scan", { store })}</p>
        <p>{t("settings.phones.guide.phone.vpn")}</p>
        <p>{t("settings.phones.guide.phone.account")}</p>
        <p>{t("settings.phones.guide.phone.unseen", { step: step("outside") })}</p>
        <p>
          {t("settings.phones.guide.phone.computer", {
            first: step("computer"),
            second: step("signIn"),
          })}
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <ChoiceGroup<PhoneKind>
          hideLabel
          label={t("settings.phones.guide.phone.kind")}
          value={kind}
          choices={[
            { value: "iPhone", label: t("settings.phones.guide.phone.iPhone") },
            { value: "android", label: t("settings.phones.guide.phone.android") },
          ]}
          onChange={setKind}
        />
        <QrCode
          small
          text={TAILSCALE_PAGES[kind]}
          name={t("settings.phones.guide.phone.picture", { store })}
        />
      </div>
    </div>
  );
}

interface PhoneTicksProps {
  readonly phones: readonly Phone[];
  readonly did: (phone: Phone) => boolean;
  /** What a phone with the tick did. */
  readonly words: string;
}

function PhoneTicks({ phones, did, words }: PhoneTicksProps) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-1 text-small">
      {phones.map((phone) => (
        <li key={phone.id} className="flex items-start gap-2">
          <Icon
            icon={did(phone) ? CircleCheck : Circle}
            className={`mt-0.5 ${did(phone) ? "text-success" : "text-ink-muted"}`}
          />
          <div className="flex min-w-0 flex-wrap gap-x-2">
            <bdi className="wrap-anywhere text-ink">{phone.name}</bdi>
            <span className="text-ink-muted">
              {did(phone) ? words : t("settings.phones.guide.home.notYet")}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface ActProps {
  readonly view: PhonesView;
  readonly onTurnOn: () => void;
  readonly onAdd: () => void;
}

/** What the person does at home, or what keeps every phone from it with the button that helps. */
function HomeHelp({ view, onTurnOn, onAdd }: ActProps) {
  const { t } = useTranslation();
  const at = homeStep(view);
  return (
    <>
      <p>{t("settings.phones.guide.home.help")}</p>
      {at === "accessOff" ? (
        <>
          <p>{t("settings.phones.guide.home.accessOff")}</p>
          <Button size="small" onClick={onTurnOn}>
            {t("settings.phones.guide.home.turnOn")}
          </Button>
        </>
      ) : null}
      {at === "noPhone" ? (
        <>
          <p>{t("settings.phones.guide.home.noPhone")}</p>
          <Button size="small" onClick={onAdd}>
            {t("settings.phones.guide.home.add")}
          </Button>
        </>
      ) : null}
      {at === "noWay" ? <p>{t("settings.phones.guide.home.noWay")}</p> : null}
      {at === "unknown" ? <p>{t("settings.phones.guide.home.unknown")}</p> : null}
    </>
  );
}

/** Before the steps, in a build that has the server: who has that on needs none of them. */
function ServerLine({
  away,
  onTurnOn,
}: Pick<PhonesView, "away"> & { readonly onTurnOn: () => void }) {
  const { t } = useTranslation();
  const line = serverLine(away);
  if (line === undefined) return null;
  return (
    <div className="flex flex-col items-start gap-2 rounded-control bg-sunken px-3 py-3 text-small text-pretty">
      <p>
        {line === "on" ? t("settings.phones.guide.serverOn") : t("settings.phones.guide.serverOff")}
      </p>
      {line === "on" ? null : (
        <Button size="small" onClick={onTurnOn}>
          {t("settings.phones.guide.serverTurnOn")}
        </Button>
      )}
    </div>
  );
}

/** How many steps are done, which a screen reader hears as it changes. */
function Progress({ done }: { readonly done: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const all = GUIDE_STEPS.length;
  return (
    <p role="status" className="text-small font-medium">
      {done === all
        ? t("settings.phones.guide.allDone")
        : t("settings.phones.guide.progress", {
            done: count(done, locale),
            all: count(all, locale),
          })}
    </p>
  );
}

interface TailscaleGuideProps {
  readonly view: PhonesView;
  /** The person's last press here did not work. */
  readonly failed: boolean;
  /** Reads again what the steps know. */
  readonly look: () => void;
  readonly actions: Pick<
    PhonesBridge,
    "openTailscalePage" | "turnPhoneAccess" | "turnPhonesAway" | "showPhoneCode"
  >;
  readonly run: (action: Promise<void>, failed?: "away") => void;
  readonly focusAfter: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}

export function TailscaleGuide(props: TailscaleGuideProps) {
  const { view, look, actions, run } = props;
  const { t } = useTranslation();
  useEffect(() => {
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [look]);
  const done = stepsDone(view);
  const shows = homeStep(view) === "phones";
  const stands = (did: PhoneTicksProps["did"], words: string) =>
    shows ? <PhoneTicks phones={view.phones} {...{ did, words }} /> : null;
  const step = (of: GuideStep) => ({ step: of, done: done.has(of) });
  return (
    <Dialog
      open
      title={t("settings.phones.guide.open")}
      description={t("settings.phones.guide.about")}
      focusAfter={props.focusAfter}
      onClose={props.onClose}
      footer={<Button onClick={props.onClose}>{t("settings.phones.close")}</Button>}
    >
      <ServerLine away={view.away} onTurnOn={() => run(actions.turnPhonesAway(true), "away")} />
      <Progress done={done.size} />
      <ol className="flex flex-col gap-5">
        <Step {...step("computer")}>
          <p>{t("settings.phones.guide.computer.help")}</p>
          <DownloadPage open={actions.openTailscalePage} />
        </Step>
        <Step {...step("signIn")}>
          <SignInHelp />
        </Step>
        <Step {...step("phone")}>
          <PhoneHelp />
        </Step>
        <Step {...step("home")} stands={stands(hasAddress, t("settings.phones.guide.home.has"))}>
          <HomeHelp
            view={view}
            onTurnOn={() => run(actions.turnPhoneAccess(true))}
            onAdd={() => run(actions.showPhoneCode())}
          />
        </Step>
        <Step
          {...step("outside")}
          stands={stands(hasCome, t("settings.phones.guide.outside.came"))}
        >
          <p>{t("settings.phones.guide.outside.help")}</p>
          <p>{t("settings.phones.guide.outside.stuck")}</p>
        </Step>
      </ol>
      {props.failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.phones.failed")}
        </p>
      ) : null}
    </Dialog>
  );
}
