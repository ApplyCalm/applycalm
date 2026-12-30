// Settings' About: the version that runs, and the app's own update, whose one button follows its
// step, as T3 Code's row does. The person downloads and installs with a press of their own.
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import type { AppUpdate, AppUpdateBridge, UpdateStep } from "../../shared/app-update.ts";
import { dayAndClock, isolated, percent } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { useKeptFocus } from "./providers/use-kept-focus.ts";
import { SettingsSection } from "./SettingsSection.tsx";

/** What the buttons do: the main process's, or the preview's made-up ones. */
export type UpdateActions = Pick<
  AppUpdateBridge,
  "checkAppUpdate" | "downloadAppUpdate" | "restartToUpdate" | "openAppRelease"
>;

interface AboutProps {
  readonly update: AppUpdate;
  readonly actions: UpdateActions;
}

interface StepProps<Kind extends UpdateStep["kind"]> extends Pick<AboutProps, "actions"> {
  readonly step: Extract<UpdateStep, { readonly kind: Kind }>;
}

const busy = (
  <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
);

function Check({ actions, again = false }: Pick<AboutProps, "actions"> & { again?: boolean }) {
  const { t } = useTranslation();
  return (
    <Button size="small" onClick={() => void actions.checkAppUpdate()}>
      {again ? t("settings.about.checkAgain") : t("settings.about.check")}
    </Button>
  );
}

/** Opens the page of the newer version, which says what is new and has its files. */
function Release({ actions, children }: Pick<AboutProps, "actions"> & { children: ReactNode }) {
  return (
    <Button size="small" onClick={() => void actions.openAppRelease()}>
      {children}
    </Button>
  );
}

/** Before a newer version is known: not looked yet, looking, none, or no answer. */
function Looked({ step, actions }: StepProps<"idle" | "checking" | "unanswered" | "newest">) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (step.kind === "checking")
    return <SettingsRow heading="h3" title={t("settings.about.checking")} control={busy} />;
  if (step.kind === "unanswered")
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.unanswered")}
        description={t("settings.about.unansweredAbout")}
        control={<Check actions={actions} again />}
      />
    );
  if (step.kind === "newest")
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.newest", { product: t("product") })}
        description={t("settings.about.checked", {
          when: dayAndClock(new Date(step.at), locale),
        })}
        control={<Check actions={actions} again />}
      />
    );
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.about.updates")}
      description={t("settings.about.idle")}
      control={<Check actions={actions} />}
    />
  );
}

function Out({ step, actions, itself }: StepProps<"out"> & { readonly itself: boolean }) {
  const { t } = useTranslation();
  const words = { product: t("product"), version: isolated(step.version) };
  if (!itself)
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.out", words)}
        description={t("settings.about.byHand")}
        control={<Release actions={actions}>{t("settings.about.openPage")}</Release>}
      />
    );
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.about.out", words)}
      description={t("settings.about.outAbout")}
      control={
        <>
          <Release actions={actions}>
            {step.failed === "install"
              ? t("settings.about.openPage")
              : t("settings.about.whatsNew")}
          </Release>
          <Button size="small" kind="main" onClick={() => void actions.downloadAppUpdate()}>
            {step.failed === undefined ? t("settings.about.download") : t("settings.about.again")}
          </Button>
        </>
      }
    >
      {step.failed === undefined ? null : (
        <p role="alert" className="text-small text-danger">
          {step.failed === "download"
            ? t("settings.about.downloadFailed")
            : t("settings.about.installFailed", words)}
        </p>
      )}
    </SettingsRow>
  );
}

/** From the press on Download until the app closes. */
function OnItsWay({ step, actions }: StepProps<"downloading" | "ready" | "installing">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const words = { product: t("product"), version: isolated(step.version) };
  if (step.kind === "downloading")
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.downloading", words)}
        description={t("settings.about.downloadingAbout")}
        control={
          <>
            {busy}
            <span data-part="update-percent" className="text-small text-ink-muted tabular-nums">
              {percent(step.percent / 100, locale)}
            </span>
          </>
        }
      />
    );
  if (step.kind === "installing")
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.installing", words)}
        description={t("settings.about.installingAbout", words)}
        control={busy}
      />
    );
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.about.ready", words)}
      description={t("settings.about.readyAbout", words)}
      control={
        <>
          <Release actions={actions}>{t("settings.about.whatsNew")}</Release>
          <Button size="small" kind="main" onClick={() => void actions.restartToUpdate()}>
            {t("settings.about.restart")}
          </Button>
        </>
      }
    />
  );
}

function UpdateStepRow({ update: { step, installs }, actions }: AboutProps) {
  const { t } = useTranslation();
  if (installs === "nobody")
    return (
      <SettingsRow
        heading="h3"
        title={t("settings.about.updates")}
        description={t("settings.about.nobody", { product: t("product") })}
      />
    );
  if (step.kind === "out") return <Out step={step} actions={actions} itself={installs === "app"} />;
  if ("version" in step) return <OnItsWay step={step} actions={actions} />;
  return <Looked step={step} actions={actions} />;
}

export function AboutSettings({ update, actions }: AboutProps) {
  const { t } = useTranslation();
  // A button goes as its step ends, and the keys stay at the row's words.
  const { words, part } = useKeptFocus();
  return (
    <SettingsSection title={t("settings.about.title", { product: t("product") })} part="about">
      <SettingsRow
        heading="h3"
        title={t("settings.about.version")}
        description={<bdi>{update.current}</bdi>}
      />
      <div {...part} data-part="app-update" data-step={update.step.kind}>
        <div ref={words} tabIndex={-1} role="status" className="outline-none">
          <UpdateStepRow update={update} actions={actions} />
        </div>
      </div>
    </SettingsSection>
  );
}
