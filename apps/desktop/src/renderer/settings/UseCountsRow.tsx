import { Button, ChoiceGroup, Dialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { choicesOf } from "../../shared/choices.ts";
import type { Language } from "../../shared/languages.ts";
import type { UseCountsBridge, UseOfDay, UseShown } from "../../shared/use-counts.ts";
import { count, listed, type Locale, longDay } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { providerName } from "./providers/provider-words.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";

interface Spoken {
  readonly language: Language;
  readonly locale: Locale;
}

const SYSTEMS = { mac: "macOS", windows: "Windows", linux: "Linux" } as const;

/** What the day is the first of, in words. */
function firstWords(t: TFunction, { ever, month, week }: UseOfDay["first"], language: Language) {
  const firsts = [
    ...(ever ? [t("settings.counts.ever")] : []),
    ...(month ? [t("settings.counts.month")] : []),
    ...(week ? [t("settings.counts.week")] : []),
  ];
  return firsts.length === 0 ? t("settings.counts.no") : listed(firsts, language);
}

/** Each thing that goes out, by its name. Nothing goes out that is not here. */
function linesOf(t: TFunction, { version, day }: UseShown, { language, locale }: Spoken) {
  const { tools, applications, turns } = day;
  const [year = 0, month = 1, date = 1] = day.day.split("-").map(Number);
  const inApp = { ar: t("settings.counts.arabic"), en: t("settings.counts.english") };
  return [
    [t("settings.counts.day"), longDay(new Date(year, month - 1, date), locale)],
    [t("settings.counts.first"), firstWords(t, day.first, language)],
    [t("settings.counts.version"), version],
    [t("settings.counts.system"), SYSTEMS[day.system]],
    [t("settings.counts.language"), inApp[day.language]],
    [
      t("settings.counts.tools"),
      tools.length === 0
        ? t("settings.counts.none")
        : listed(
            tools.map((tool) => providerName(t, tool)),
            language,
          ),
    ],
    [t("settings.counts.phone"), day.phone ? t("settings.counts.yes") : t("settings.counts.no")],
    [t("settings.counts.started"), count(applications.started, locale)],
    [t("settings.counts.sent"), count(applications.sent, locale)],
    [t("settings.counts.searches"), count(day.searches, locale)],
    [t("settings.counts.done"), count(turns.done, locale)],
    [t("settings.counts.stopped"), count(turns.stopped, locale)],
    [t("settings.counts.limit"), count(turns.failed.limit, locale)],
    [t("settings.counts.signedOut"), count(turns.failed.signedOut, locale)],
    [t("settings.counts.other"), count(turns.failed.other, locale)],
  ] as const;
}

interface SeeProps {
  readonly shown: UseShown | "failed";
  readonly on: boolean;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAgain: () => void;
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** Everything that goes out for today, as far as the day went. */
function SeeDialog({ shown, on, open, onClose, onAgain, focusAfter }: SeeProps) {
  const { t } = useTranslation();
  const spoken = { language: useLanguage(), locale: useLocale() };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("settings.counts.title")}
      description={on ? t("settings.counts.soFar") : t("settings.counts.soFarOff")}
      focusAfter={focusAfter}
      footer={
        <Button kind="main" onClick={onClose}>
          {t("settings.counts.close")}
        </Button>
      }
    >
      {shown === "failed" ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-danger">
            {t("settings.counts.failed")}
          </p>
          <Button onClick={onAgain}>{t("settings.counts.again")}</Button>
        </div>
      ) : (
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
          {linesOf(t, shown, spoken).map(([name, says]) => (
            <div key={name} className="contents">
              <dt className="text-ink-muted">{name}</dt>
              <dd className="text-end text-ink">
                <bdi>{says}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-small text-pretty text-ink-muted">{t("settings.counts.address")}</p>
    </Dialog>
  );
}

interface UseCountsRowProps extends UseCountsBridge {
  readonly state: SettingsState;
}

/** Whether ApplyCalm's own server gets the counts of each day of use, and what they are. */
export function UseCountsRow({ state, countsToday }: UseCountsRowProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<UseShown | "failed" | null>();
  const [open, setOpen] = useState(false);
  const see = useRef<HTMLButtonElement>(null);
  const on = choicesOf(state.settings).countsUse;
  const read = () => {
    countsToday().then(setShown, () => setShown("failed"));
  };
  const first = useEffectEvent(read);
  useEffect(() => first(), []);
  // Not known yet, or a build that sends none.
  if (shown === undefined || shown === null) return null;
  return (
    <SettingsRow
      heading="h3"
      part="use-counts"
      title={t("settings.counts.label")}
      description={t("settings.counts.about")}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={t("settings.counts.label")}
          value={on ? "on" : "off"}
          choices={[
            { value: "on", label: t("settings.counts.on") },
            { value: "off", label: t("settings.counts.off") },
          ]}
          onChange={(choice) => state.choose({ countsUse: choice === "on" })}
        />
      }
    >
      <Button
        ref={see}
        size="small"
        className="self-start"
        onClick={() => {
          read();
          setOpen(true);
        }}
      >
        {t("settings.counts.see")}
      </Button>
      <SeeDialog
        shown={shown}
        on={on}
        open={open}
        onClose={() => setOpen(false)}
        onAgain={read}
        focusAfter={see}
      />
    </SettingsRow>
  );
}
