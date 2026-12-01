import { FileText, Plus } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { directionOf } from "../../shared/settings.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { count, dayMonth, sinceShort } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { CVS, PRINTED_NAME } from "../preview/data/cvs.ts";
import { NOW } from "../preview/data/index.ts";
import { findEntry } from "../preview/data/profile.ts";
import type { Cv } from "../preview/model.ts";
import { Button, CutText, Dot, FOCUS, Icon, PageHeader } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { Fact } from "../workspace/Facts.tsx";
import { languageName } from "../workspace/words.ts";

const BY_LAST_USE = CVS.toSorted((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime());

/** The CV a route names, or the one used last. */
function openCv(id: string | undefined): Cv {
  const cv = BY_LAST_USE.find((candidate) => candidate.id === id) ?? BY_LAST_USE[0];
  if (cv === undefined) throw new Error("The preview has no CV");
  return cv;
}

function entryOf(id: string) {
  const found = findEntry(id);
  if (found === undefined) throw new Error(`The profile has no entry "${id}"`);
  return found;
}

/** A row of the list: the CV's name and when it was last used, then its language and title. */
function CvRow({ cv, selected }: { readonly cv: Cv; readonly selected: boolean }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <a
      href={`#preview/cv/${cv.id}`}
      aria-current={selected ? "true" : undefined}
      className={`flex h-14 items-center gap-3 rounded-control px-3 hover:bg-sunken aria-[current=true]:bg-line ${FOCUS}`}
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-raised text-ink-muted"
      >
        <Icon icon={FileText} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <CutText data-name="" text={cv.name} className="min-w-0 flex-1 text-body font-medium" />
          <span className="shrink-0 text-meta text-ink-muted tabular-nums">
            {sinceShort(cv.lastUsed, NOW, language)}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
          <span className="shrink-0">{languageName(t, cv.language)}</span>
          <Dot />
          <CutText text={cv.headline} className="min-w-0" />
        </span>
      </span>
    </a>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-heading font-medium">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The profile entries the CV shows, in its order, each opening in My profile. */
function Entries({ cv }: { readonly cv: Cv }) {
  const language = useLanguage();
  const lines = cv.sections.flatMap((section) => section.lines);
  return (
    <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-raised">
      {lines.map((line, index) => {
        const { job, entry } = entryOf(line.entry);
        return (
          <li key={line.entry}>
            <a
              href={`#preview/profile/${entry.id}`}
              className={`flex items-center gap-3 px-4 py-2 hover:bg-sunken ${FOCUS}`}
            >
              <span className="w-4 shrink-0 text-small text-ink-muted tabular-nums">
                {count(index + 1, language)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span data-entry="" className="text-body">
                  <bdi>{entry.name}</bdi>
                </span>
                <span className="text-small text-ink-muted">
                  <bdi>{job.company}</bdi>
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/** The CV as it prints, in its own language and direction, on the paper sheet. */
function Sheet({ cv }: { readonly cv: Cv }) {
  return (
    <div
      data-sheet=""
      lang={cv.language}
      dir={directionOf(cv.language)}
      className="rounded-sheet bg-paper px-6 py-5 text-small shadow-sheet"
    >
      <p className="text-heading font-medium">{PRINTED_NAME[cv.language]}</p>
      <p className="text-ink-muted">{cv.headline}</p>
      <p className="mt-3">{cv.summary}</p>
      {cv.sections.map((section) => (
        <section key={section.heading} className="mt-4">
          <h4 className="border-b border-line pb-1 font-medium">{section.heading}</h4>
          <ul className="mt-2 flex flex-col gap-2">
            {section.lines.map((line) => (
              <li key={line.entry}>{line.text}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The open CV beside the list, as an application's record sits beside the Applications list. */
function CvRecord({ cv }: { readonly cv: Cv }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const id = useId();
  return (
    <section
      data-part="record"
      aria-labelledby={id}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto"
    >
      <header className="flex flex-col gap-3 border-b border-line px-6 pt-4 pb-4">
        <div className="min-w-0">
          <h2 id={id} className="text-title leading-snug font-medium">
            <bdi>{cv.name}</bdi>
          </h2>
          <p className="text-small text-ink-muted">
            <bdi>{cv.headline}</bdi>
          </p>
        </div>
        <dl aria-label={t("cvs.facts")} className="flex flex-wrap gap-1.5">
          <Fact name={t("cvs.language")}>{languageName(t, cv.language)}</Fact>
          <Fact name={t("cvs.template")}>{t("cvs.classic")}</Fact>
          <Fact name={t("cvs.lastUsed")}>{dayMonth(cv.lastUsed, language)}</Fact>
        </dl>
      </header>
      <div className="flex max-w-2xl flex-col gap-6 px-6 py-6">
        <Section title={t("cvs.entries")}>
          <Entries cv={cv} />
        </Section>
        <Section title={t("cvs.preview")}>
          <Sheet cv={cv} />
        </Section>
      </div>
    </section>
  );
}

interface CvsProps {
  readonly route: string;
  readonly selectedId: string | undefined;
  readonly state: SettingsState;
}

/**
 * The CVs page: the person's CVs, each built on the one profile, beside the open one. It opens
 * on the CV used last (PRD, Screens; DESIGN.md, The CVs page).
 */
export function Cvs({ route, selectedId, state }: CvsProps) {
  const { t } = useTranslation();
  const open = openCv(selectedId);
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.cv")}>
          <Button kind="main" icon={Plus}>
            {t("cvs.add")}
          </Button>
        </PageHeader>
        <div className="flex min-h-0 flex-1">
          <div
            data-part="list"
            className="min-h-0 w-list-narrow shrink-0 overflow-y-auto border-e border-line wide:w-list"
          >
            <ul aria-label={t("cvs.list")} className="flex flex-col gap-0.5 p-4">
              {BY_LAST_USE.map((cv) => (
                <li key={cv.id}>
                  <CvRow cv={cv} selected={cv.id === open.id} />
                </li>
              ))}
            </ul>
          </div>
          <CvRecord key={open.id} cv={open} />
        </div>
      </div>
    </AppFrame>
  );
}
