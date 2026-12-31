// Everything that goes out for a day of use, for a person who wants to see it first.
import { Button, Dialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { Language } from "../../shared/languages.ts";
import type { UseOfDay } from "../../shared/use-counts.ts";
import { count, listed, type Locale, longDay } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { providerName } from "./providers/provider-words.ts";

interface Spoken {
  readonly t: TFunction;
  readonly language: Language;
  readonly locale: Locale;
}
interface Line {
  readonly name: string;
  readonly says: string;
}

const SYSTEMS = { mac: "macOS", windows: "Windows", linux: "Linux" } as const;

function aboutTheApp({ t, language, locale }: Spoken, use: UseOfDay): readonly Line[] {
  const [year = 0, month = 1, date = 1] = use.day.split("-").map(Number);
  const inApp = { ar: t("settings.counts.arabic"), en: t("settings.counts.english") };
  const tools = use.tools.map((tool) => providerName(t, tool));
  const whether = (is: boolean) => (is ? t("settings.counts.yes") : t("settings.counts.no"));
  return [
    { name: t("settings.counts.day"), says: longDay(new Date(year, month - 1, date), locale) },
    { name: t("settings.counts.ever"), says: whether(use.first.ever) },
    { name: t("settings.counts.week"), says: whether(use.first.week) },
    { name: t("settings.counts.month"), says: whether(use.first.month) },
    { name: t("settings.counts.version"), says: use.version },
    { name: t("settings.counts.system"), says: SYSTEMS[use.system] },
    { name: t("settings.counts.language"), says: inApp[use.language] },
    { name: t("settings.counts.phone"), says: whether(use.phone) },
    {
      name: t("settings.counts.tools"),
      says: tools.length === 0 ? t("settings.counts.none") : listed(tools, language),
    },
  ];
}

const whatYouDid = ({ t, locale }: Spoken, use: UseOfDay): readonly Line[] => [
  { name: t("settings.counts.started"), says: count(use.applications.started, locale) },
  { name: t("settings.counts.sent"), says: count(use.applications.sent, locale) },
  { name: t("settings.counts.searches"), says: count(use.searches, locale) },
];

const howWorkEnded = ({ t, locale }: Spoken, { turns }: UseOfDay): readonly Line[] => [
  { name: t("settings.counts.done"), says: count(turns.done, locale) },
  { name: t("settings.counts.stopped"), says: count(turns.stopped, locale) },
  { name: t("settings.counts.limit"), says: count(turns.failed.limit, locale) },
  { name: t("settings.counts.signedOut"), says: count(turns.failed.signedOut, locale) },
  { name: t("settings.counts.other"), says: count(turns.failed.other, locale) },
];

function Group({ title, lines }: { readonly title: string; readonly lines: readonly Line[] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-body font-medium text-ink">{title}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
        {lines.map(({ name, says }) => (
          <div key={name} className="contents">
            <dt className="text-ink-muted">{name}</dt>
            <dd className="text-end text-ink">
              <bdi>{says}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Each thing that goes out, by its name. Nothing goes out that is not here. */
function WholeDay({ use, on }: { readonly use: UseOfDay; readonly on: boolean }) {
  const { t } = useTranslation();
  const spoken = { t, language: useLanguage(), locale: useLocale() };
  return (
    <>
      <p className="text-ink-muted">
        {on ? t("settings.counts.soFar") : t("settings.counts.soFarOff")}
      </p>
      <div className="grid grid-cols-2 gap-x-10">
        <Group title={t("settings.counts.app")} lines={aboutTheApp(spoken, use)} />
        <div className="flex flex-col gap-5">
          <Group title={t("settings.counts.did")} lines={whatYouDid(spoken, use)} />
          <Group title={t("settings.counts.ended")} lines={howWorkEnded(spoken, use)} />
        </div>
      </div>
      <p className="text-small text-pretty text-ink-muted">{t("settings.counts.address")}</p>
    </>
  );
}

interface UseCountsDialogProps {
  readonly shown: UseOfDay | "failed";
  /** Today is being read again. */
  readonly reading: boolean;
  readonly on: boolean;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAgain: () => void;
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** Everything that goes out for today, as far as the day went. */
export function UseCountsDialog(props: UseCountsDialogProps) {
  const { shown, reading, on, open, onClose, onAgain, focusAfter } = props;
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("settings.counts.title")}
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
          <Button disabled={reading} onClick={onAgain}>
            {reading ? t("settings.counts.reading") : t("settings.counts.again")}
          </Button>
        </div>
      ) : (
        <WholeDay use={shown} on={on} />
      )}
    </Dialog>
  );
}
