import { FileText, Pencil, Plus } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CvTemplate } from "@applycalm/resume-engine/templates";
import { AppFrame } from "../frame/AppFrame.tsx";
import { BuildLink } from "../cv-build/BuildLink.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { ImportUnderWay } from "../cv-import/ImportUnderWay.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { count, dayMonth, isolated, sinceShort } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { Button, CutText, Dot, FOCUS, Icon, PAGE_ICON, PageHeader } from "@applycalm/ui";
import { ActionLink } from "../profile/parts.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import { AddedNote } from "./AddedNote.tsx";
import type { Added } from "./last-added.ts";
import type { SettingsState } from "../use-settings.ts";
import { Fact } from "../workspace/Facts.tsx";
import type { OwnFileActions } from "./own-file.ts";
import { SentFile } from "./SentFile.tsx";
import { Sheet } from "./Sheet.tsx";
import { TemplatePicker } from "./TemplatePicker.tsx";
import { templateWords } from "./templates.ts";
import type { CvEntryLink, CvItem, CvsView, OpenCv } from "./view.ts";

/** When the CV was last used, as `say` writes a date, or that no application has used it yet. */
function useLastUsed(cv: CvItem, say: (date: Date) => string): string {
  const { t } = useTranslation();
  return cv.lastUsed === undefined ? t("cvs.notUsed") : say(cv.lastUsed);
}

interface CvRowProps {
  readonly cv: CvItem;
  readonly selected: boolean;
  readonly now: Date;
}

/** A row of the list: the CV's name and when it was last used, then its language and title. */
function CvRow({ cv, selected, now }: CvRowProps) {
  const language = useLanguage();
  const locale = useLocale();
  const { base } = useFrameData();
  const used = useLastUsed(cv, (date) => sinceShort(date, now, locale));
  return (
    <a
      href={`${base}cv/${cv.id}`}
      aria-current={selected ? "true" : undefined}
      className={`flex h-14 items-center gap-3 rounded-control px-3 hover:bg-lit/60 aria-[current=true]:bg-lit ${FOCUS}`}
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-raised"
      >
        <Icon icon={FileText} className={PAGE_ICON.pink} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <CutText data-name="" text={cv.name} className="min-w-0 flex-1 text-body font-medium" />
          <span className="shrink-0 text-meta text-ink-muted tabular-nums">{used}</span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
          <span className="shrink-0">{nameOfLanguage(cv.language, language)}</span>
          <Dot />
          <CutText text={cv.title} className="min-w-0" />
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
function Entries({ entries }: { readonly entries: readonly CvEntryLink[] }) {
  const locale = useLocale();
  const { base } = useFrameData();
  return (
    <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-raised">
      {entries.map((entry, index) => (
        <li key={entry.id}>
          <a
            href={`${base}profile/${entry.id}`}
            className={`flex items-center gap-3 px-4 py-2 hover:bg-lit ${FOCUS}`}
          >
            <span className="w-4 shrink-0 text-small text-ink-muted tabular-nums">
              {count(index + 1, locale)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span data-entry="" className="text-body">
                <bdi>{entry.name}</bdi>
              </span>
              <span className="text-small text-ink-muted">
                <bdi>{entry.org}</bdi>
              </span>
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Saves the template the person chose for the CV with `id`. Undefined on a preview page. */
type ChooseTemplate = ((id: string, template: CvTemplate) => Promise<void>) | undefined;

interface TemplateProps {
  readonly cv: OpenCv;
  readonly choose: ChooseTemplate;
}

interface CvRecordProps extends TemplateProps {
  readonly added: Added | undefined;
  readonly ownFile: OwnFileActions | undefined;
}

/** The templates, one of which the CV prints in from the moment the person chooses it. */
function Template({ cv, choose }: TemplateProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const save = async (template: CvTemplate) => {
    setFailed(false);
    try {
      await choose?.(cv.id, template);
    } catch (error) {
      // The person sees that nothing was saved. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <Section title={t("cvs.template")}>
      <TemplatePicker
        printable={cv.printable}
        chosen={cv.printable.template}
        choose={(template) => void save(template)}
      />
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.saveFailed")}
        </p>
      ) : null}
      {cv.original?.goes === true ? (
        <p className="text-small text-pretty">{t("cvs.templateSwaps")}</p>
      ) : null}
      <p className="text-small text-pretty text-ink-muted">{t("cvs.keepFile")}</p>
    </Section>
  );
}

/** The open CV beside the list, as an application's record sits beside the Applications list. */
function CvRecord({ cv, added, choose, ownFile }: CvRecordProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const id = useId();
  const { base } = useFrameData();
  const used = useLastUsed(cv, (date) => dayMonth(date, locale));
  return (
    <section
      data-part="record"
      aria-labelledby={id}
      className="min-h-0 min-w-0 flex-1 page-scroll overflow-y-auto"
    >
      <header className="flex flex-col gap-3 border-b border-line px-6 pt-4 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={id} className="text-title leading-snug font-medium">
              <bdi>{cv.name}</bdi>
            </h2>
            <p className="text-small text-ink-muted">
              <bdi>{cv.title}</bdi>
            </p>
          </div>
          <ActionLink
            href={`${base}cv/${cv.id}/edit`}
            icon={Pencil}
            name={t("cvs.editNamed", { name: isolated(cv.name) })}
          >
            {t("profile.edit")}
          </ActionLink>
        </div>
        <dl aria-label={t("cvs.facts")} className="flex flex-wrap gap-1.5">
          <Fact name={t("cvs.language")}>{nameOfLanguage(cv.language, language)}</Fact>
          <Fact name={t("cvs.template")}>{templateWords(t)[cv.printable.template].name}</Fact>
          <Fact name={t("cvs.lastUsed")}>{used}</Fact>
        </dl>
      </header>
      <div className="flex max-w-2xl flex-col gap-6 px-6 py-6">
        {added ? <AddedNote {...added} /> : null}
        <Section title={t("cvs.sent")}>
          <SentFile cv={cv} actions={ownFile} />
        </Section>
        <Section title={t("cvs.entries")}>
          <Entries entries={cv.entries} />
          <p className="text-small text-pretty text-ink-muted">{t("cvs.entriesHint")}</p>
        </Section>
        <Template cv={cv} choose={choose} />
        <Section title={t("cvs.preview")}>
          {cv.original?.goes === true ? (
            <p className="text-small text-pretty text-ink-muted">{t("cvs.previewMade")}</p>
          ) : null}
          <Sheet printable={cv.printable} name={cv.name} />
        </Section>
      </div>
    </section>
  );
}

/** The page before the person has any CV: what a CV is here, and how one is added. */
function NoCvs() {
  const { t } = useTranslation();
  const { cvImport } = useFrameData();
  return (
    <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-2 px-6 py-6">
        <p className="text-body text-ink-muted">{t("cvs.intro")}</p>
        {cvImport ? (
          <ImportUnderWay status={cvImport} />
        ) : (
          <>
            <p className="text-body text-ink-muted">{t("cvs.none")}</p>
            <p className="text-body">{t("cvBuild.offerCv")}</p>
            <div className="flex flex-wrap gap-2">
              <BuildLink kind="main" />
              <PageLink size="usual" icon={Plus} to="cv/import" words={t("cvs.add")} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface CvsProps {
  readonly route: string;
  /** Undefined while the CVs are read, when the page shows its header only. */
  readonly view: CvsView | undefined;
  /** Reads once more, once they could not be read. */
  readonly readAgain?: (() => Promise<void>) | undefined;
  /** The time the list's "last used" counts from. */
  readonly now: Date;
  readonly state: SettingsState;
  readonly choose?: ChooseTemplate;
  readonly ownFile?: OwnFileActions;
  /** What the import that has just made the open CV saved, for the note over it. */
  readonly added?: Added | undefined;
}

/**
 * The CVs page: the person's CVs, each built on the one profile, beside the open one. It opens
 * on the CV used last (PRD, Screens; DESIGN.md, The CVs page).
 */
export function Cvs({ route, view, readAgain, now, state, ...actions }: CvsProps) {
  const { t } = useTranslation();
  const { base, cvImport } = useFrameData();
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.cv")}>
          {/* With no CV yet, or one under way, the page's own button leads there. */}
          {cvImport || view?.open === undefined ? null : <BuildLink />}
          <Button
            // An import under way comes first, and its own button on the page leads to it.
            kind={cvImport || view?.open === undefined ? "quiet" : "main"}
            icon={Plus}
            onClick={() => {
              location.hash = `${base}cv/import`;
            }}
          >
            {t("cvs.add")}
          </Button>
        </PageHeader>
        <CvsBody view={view} readAgain={readAgain} now={now} {...actions} />
      </div>
    </AppFrame>
  );
}

type CvsBodyProps = Omit<CvsProps, "route" | "state">;

/** The list beside the open CV, or what the page says with no CV, or while it has none to show. */
function CvsBody({ view, readAgain, now, choose, ownFile, added }: CvsBodyProps) {
  const { t } = useTranslation();
  const { cvImport } = useFrameData();
  if (view === undefined)
    return readAgain === undefined ? null : (
      <ReadFailed
        words={t("cvs.readFailed")}
        again={readAgain}
        className="mx-auto w-full max-w-2xl px-6 py-6"
      />
    );
  const { open } = view;
  if (open === undefined) return <NoCvs />;
  return (
    <div className="flex min-h-0 flex-1">
      <div
        data-part="list"
        className="min-h-0 w-list-narrow shrink-0 page-scroll overflow-y-auto border-e border-line wide:w-list"
      >
        {cvImport ? (
          <div className="border-b border-line p-4">
            <ImportUnderWay status={cvImport} />
          </div>
        ) : null}
        <ul aria-label={t("cvs.list")} className="flex flex-col gap-0.5 p-4">
          {view.cvs.map((cv) => (
            <li key={cv.id}>
              <CvRow cv={cv} selected={cv.id === open.id} now={now} />
            </li>
          ))}
        </ul>
      </div>
      <CvRecord key={open.id} cv={open} added={added} choose={choose} ownFile={ownFile} />
    </div>
  );
}
