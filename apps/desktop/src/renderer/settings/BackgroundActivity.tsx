import { Button, ChoiceGroup, Dialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type BackgroundChoice,
  type BackgroundRules,
  CHECK_DAYS,
  choiceOfRules,
  type Profile,
  rulesOf,
} from "../../shared/background.ts";
import { choicesOf } from "../../shared/choices.ts";
import type { Settings } from "../../shared/settings.ts";
import { daysLong } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { onWindows } from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { OnOffRow } from "./WhileWorking.tsx";

/** What a profile does, or that the person's own rules hold. */
function aboutOf(t: TFunction, choice: BackgroundChoice): string {
  if (choice === "balanced") return t("settings.background.aboutBalanced");
  if (choice === "performance") return t("settings.background.aboutPerformance");
  if (choice === "battery-saver") return t("settings.background.aboutBatterySaver");
  return t("settings.background.aboutOwn");
}

const chosenIn = (settings: Settings): BackgroundChoice => choicesOf(settings).background;

type ChangeRules = (part: Partial<BackgroundRules>) => void;

/** How often a saved job is checked, as T3 Code's interval of its git fetch, which 0 turns off. */
function OftenRow(props: { readonly rules: BackgroundRules; readonly change: ChangeRules }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <SettingsRow
      heading="h3"
      stacked
      title={t("settings.background.often")}
      description={t("settings.background.oftenAbout")}
      control={
        <ChoiceGroup
          hideLabel
          label={t("settings.background.often")}
          value={String(props.rules.checkDays)}
          choices={CHECK_DAYS.map((days) => ({
            value: String(days),
            label: days === 0 ? t("settings.background.onlyOpened") : daysLong(days, locale),
          }))}
          onChange={(chosen) => {
            const checkDays = CHECK_DAYS.find((days) => String(days) === chosen);
            if (checkDays !== undefined) props.change({ checkDays });
          }}
        />
      }
    />
  );
}

/** Each rule on its own, as T3 Code's Advanced. Rules that match a profile choose that profile. */
function DetailRows({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const rules = rulesOf(chosenIn(state.settings));
  // Built on the settings as saved last, so two quick presses keep both changes.
  const change: ChangeRules = (part) =>
    void state.saveWith((latest) =>
      window.applycalm.changeSettings({
        background: choiceOfRules({ ...rulesOf(chosenIn(latest)), ...part }),
      }),
    );
  const words = { on: t("settings.background.on"), off: t("settings.background.off") };
  return (
    <div className="flex flex-col divide-y divide-line rounded-card border border-line">
      <OftenRow rules={rules} change={change} />
      <OnOffRow
        {...words}
        title={t("settings.background.locked")}
        description={t("settings.background.lockedAbout")}
        value={rules.locked}
        onChange={(locked) => change({ locked })}
      />
      <OnOffRow
        {...words}
        title={t("settings.background.lowPower")}
        description={
          onWindows()
            ? t("settings.background.lowPowerWindows")
            : t("settings.background.lowPowerAbout")
        }
        value={rules.lowPower}
        onChange={(lowPower) => change({ lowPower })}
      />
      <OnOffRow
        {...words}
        title={t("settings.background.battery")}
        description={t("settings.background.batteryAbout")}
        value={rules.battery}
        onChange={(battery) => change({ battery })}
      />
    </div>
  );
}

interface DetailsProps {
  readonly state: SettingsState;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** The window with each rule, which saves a choice at once, as the page behind it does. */
function Details(props: DetailsProps) {
  const { t } = useTranslation();
  const { state } = props;
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={t("settings.background.section")}
      description={t("settings.background.detailsAbout")}
      focusAfter={props.focusAfter}
      footer={
        <>
          <Button
            disabled={chosenIn(state.settings) === "balanced"}
            className="disabled:bg-sunken disabled:text-ink-muted"
            onClick={() => state.choose({ background: "balanced" })}
          >
            {t("settings.background.reset")}
          </Button>
          <Button kind="main" onClick={props.onClose}>
            {t("settings.background.done")}
          </Button>
        </>
      }
    >
      <DetailRows state={state} />
      <SaveFailed state={state} />
    </Dialog>
  );
}

/** When ApplyCalm does by itself what nobody waits for, as T3 Code's Background activity. */
export function BackgroundActivity({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLButtonElement>(null);
  const choice = chosenIn(state.settings);
  const about = (
    <div className="flex flex-col gap-1">
      <p>{aboutOf(t, choice)}</p>
      <p>{t("settings.background.never")}</p>
    </div>
  );
  return (
    <SettingsSection title={t("settings.background.section")} part="background">
      <SettingsRow
        heading="h3"
        stacked
        title={t("settings.background.label")}
        description={about}
        control={
          <>
            <ChoiceGroup<Profile>
              hideLabel
              label={t("settings.background.label")}
              value={typeof choice === "string" ? choice : null}
              choices={[
                { value: "balanced", label: t("settings.background.balanced") },
                { value: "performance", label: t("settings.background.performance") },
                { value: "battery-saver", label: t("settings.background.batterySaver") },
              ]}
              onChange={(background) => state.choose({ background })}
            />
            <Button ref={details} onClick={() => setOpen(true)}>
              {t("settings.background.details")}
            </Button>
          </>
        }
      />
      <Details state={state} open={open} onClose={() => setOpen(false)} focusAfter={details} />
    </SettingsSection>
  );
}
