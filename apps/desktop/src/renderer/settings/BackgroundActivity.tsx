import { Button, ChoiceGroup, Dialog, FOCUS } from "@applycalm/ui";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { type RefObject, useId, useRef, useState } from "react";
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
import { useLocale } from "../i18n.ts";
import { onMac, onWindows } from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import {
  heldOn,
  oftenWords,
  profilesOn,
  rulesInWords,
  type System,
  tellsLowPower,
} from "./background-words.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { OnOffRow } from "./WhileWorking.tsx";

const systemHere = (): System => (onMac() ? "mac" : onWindows() ? "windows" : "other");

const chosenIn = (settings: Settings): BackgroundChoice => choicesOf(settings).background;

type ChangeRules = (part: Partial<BackgroundRules>) => void;

/** How often a job is checked, as T3 Code's interval of its git fetch, which 0 turns off. */
function OftenRow(props: { readonly rules: BackgroundRules; readonly change: ChangeRules }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { checkDays: chosenDays } = props.rules;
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
          value={String(chosenDays)}
          choices={CHECK_DAYS.map((days) => ({
            value: String(days),
            label: oftenWords(t, days, locale),
          }))}
          onChange={(chosen) => {
            const checkDays = CHECK_DAYS.find((days) => String(days) === chosen);
            if (checkDays !== undefined) props.change({ checkDays });
          }}
        />
      }
    >
      {chosenDays === 0 ? (
        <p role="status" className="text-small text-ink">
          {t("settings.background.noPause")}
        </p>
      ) : null}
    </SettingsRow>
  );
}

/** Each rule on its own, as T3 Code's Advanced. Rules that match a profile choose that profile. */
function RuleRows({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const rules = rulesOf(chosenIn(state.settings));
  // Built on the settings as saved last, so two quick presses keep both changes.
  const change: ChangeRules = (part) =>
    void state.saveWith((latest) =>
      window.applycalm.changeSettings({
        background: choiceOfRules({ ...rulesOf(chosenIn(latest)), ...part }),
      }),
    );
  const pause = {
    on: t("settings.background.on"),
    off: t("settings.background.off"),
    disabled: rules.checkDays === 0,
  };
  return (
    <div className="flex flex-col divide-y divide-line rounded-card border border-line">
      <OftenRow rules={rules} change={change} />
      <OnOffRow
        {...pause}
        title={t("settings.background.locked")}
        description={t("settings.background.lockedAbout")}
        value={rules.locked}
        onChange={(locked) => change({ locked })}
      />
      {tellsLowPower(systemHere()) ? (
        <OnOffRow
          {...pause}
          title={t("settings.background.lowPower")}
          description={t("settings.background.lowPowerAbout")}
          value={rules.lowPower}
          onChange={(lowPower) => change({ lowPower })}
        />
      ) : null}
      <OnOffRow
        {...pause}
        title={t("settings.background.battery")}
        description={t("settings.background.batteryAbout")}
        value={rules.battery}
        onChange={(battery) => change({ battery })}
      />
    </div>
  );
}

interface RulesProps {
  readonly state: SettingsState;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** The window with each rule, which saves a choice at once, as the page behind it does. */
function RulesDialog(props: RulesProps) {
  const { t } = useTranslation();
  const { state } = props;
  const done = useRef<HTMLButtonElement>(null);
  const system = systemHere();
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={t("settings.background.change")}
      description={t("settings.background.changeAbout")}
      focusAfter={props.focusAfter}
      footer={
        <>
          {heldOn(chosenIn(state.settings), system) === "balanced" ? null : (
            <Button
              onClick={() => {
                // The button goes once Balanced holds, and would take the keyboard's place with it.
                done.current?.focus();
                state.choose({ background: "balanced" });
              }}
            >
              {t("settings.background.reset")}
            </Button>
          )}
          <Button ref={done} kind="main" onClick={props.onClose}>
            {t("settings.background.done")}
          </Button>
        </>
      }
    >
      <RuleRows state={state} />
      <SaveFailed state={state} />
    </Dialog>
  );
}

interface ProfileRowProps {
  readonly value: Profile | "own";
  readonly name: string;
  readonly rules: BackgroundRules;
}

/** One profile with what it does, in the look of the CVs a person picks from (Cards.tsx). */
function ProfileRow({ value, name, rules }: ProfileRowProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  return (
    <Radio.Root
      value={value}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-rules`}
      className={`group flex cursor-pointer items-center gap-3 rounded-control border border-line px-3 py-2 text-start hover:bg-lit data-checked:border-link data-checked:bg-lit ${FOCUS}`}
    >
      <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong group-data-checked:border-link">
        <Radio.Indicator className="size-2 rounded-full bg-link" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span id={`${id}-name`} className="text-body font-medium text-ink">
          {name}
        </span>
        <span id={`${id}-rules`} className="text-small text-ink-muted">
          {rulesInWords(t, rules, systemHere(), locale)}
        </span>
      </span>
    </Radio.Root>
  );
}

/** The profiles, and the person's own rules while those hold. */
function ProfileRows({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const choice = chosenIn(state.settings);
  const held = heldOn(choice, systemHere());
  const names = {
    balanced: t("settings.background.balanced"),
    performance: t("settings.background.performance"),
    "battery-saver": t("settings.background.batterySaver"),
  };
  return (
    <RadioGroup<Profile | "own">
      aria-label={t("settings.background.label")}
      value={held}
      onValueChange={(next) => (next === "own" ? undefined : state.choose({ background: next }))}
      className="flex flex-col gap-2"
    >
      {profilesOn(systemHere()).map((name) => (
        <ProfileRow key={name} value={name} name={names[name]} rules={rulesOf(name)} />
      ))}
      {held === "own" ? (
        <ProfileRow value="own" name={t("settings.background.own")} rules={rulesOf(choice)} />
      ) : null}
    </RadioGroup>
  );
}

/** When ApplyCalm does by itself what nobody waits for, as T3 Code's Background activity. */
export function BackgroundActivity({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  const about = (
    <div className="flex flex-col gap-2">
      <p>{t("settings.background.about")}</p>
      <p>{t("settings.background.only")}</p>
      {systemHere() === "mac" ? <p>{t("settings.background.hot")}</p> : null}
    </div>
  );
  return (
    <SettingsSection
      title={t("settings.background.section")}
      part="background"
      // The window says it while it is open.
      after={open ? undefined : <SaveFailed state={state} />}
    >
      <SettingsRow heading="h3" title={t("settings.background.label")} description={about}>
        <ProfileRows state={state} />
        <Button ref={change} className="self-start" onClick={() => setOpen(true)}>
          {t("settings.background.change")}
        </Button>
      </SettingsRow>
      <OnOffRow
        title={t("settings.background.versions")}
        description={t("settings.background.versionsAbout")}
        on={t("settings.background.on")}
        off={t("settings.background.off")}
        value={choicesOf(state.settings).toolVersions}
        onChange={(toolVersions) => state.choose({ toolVersions })}
      />
      <OnOffRow
        title={t("settings.background.runs")}
        description={[
          t("settings.background.runsAbout"),
          ...(systemHere() === "other" ? [t("settings.background.runsIcon")] : []),
        ].join(" ")}
        on={t("settings.background.on")}
        off={t("settings.background.off")}
        value={choicesOf(state.settings).runsWithoutWindow}
        onChange={(runsWithoutWindow) => state.choose({ runsWithoutWindow })}
      />
      <RulesDialog state={state} open={open} onClose={() => setOpen(false)} focusAfter={change} />
    </SettingsSection>
  );
}
