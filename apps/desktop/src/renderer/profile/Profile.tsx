import type { TFunction } from "i18next";
import { FilePlus, Pencil, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { BuildLink } from "../cv-build/BuildLink.tsx";
import { ImportUnderWay } from "../cv-import/ImportUnderWay.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import type { Contact, Job, Profile as ProfileData } from "../../shared/profile.ts";
import { Button, Dot, PageHeader } from "@applycalm/ui";
import { ReadFailed } from "../ReadFailed.tsx";
import type { SettingsState } from "../use-settings.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { ActionLink, Fact, FactLines, Rows, Section, someYears } from "./parts.tsx";
import { PreferencesSection } from "./PreferencesSection.tsx";
import { EntryItem, MoreSections, WorkItem } from "./Sections.tsx";

/** Each fact the person gave, in this order. A fact they did not give is left out. */
function facts(t: TFunction, contact: Contact): readonly [string, ReactNode][] {
  const all: [string, ReactNode | undefined][] = [
    [t("profile.email"), contact.email && <bdi dir="ltr">{contact.email}</bdi>],
    [t("profile.phone"), contact.phone && <bdi dir="ltr">{contact.phone}</bdi>],
    [t("profile.place"), contact.place && <bdi>{contact.place}</bdi>],
    [t("profile.links"), contact.links.length > 0 && <FactLines lines={contact.links} dir="ltr" />],
    [
      t("profile.rightToWork"),
      contact.rightToWork.length > 0 && <FactLines lines={contact.rightToWork} />,
    ],
    [t("profile.notice"), contact.notice && <bdi>{contact.notice}</bdi>],
    [
      t("profile.languages"),
      contact.languages.length > 0 && <FactLines lines={contact.languages} />,
    ],
  ];
  return all.flatMap(([name, value]) => (value ? [[name, value] as const] : []));
}

function ContactFacts({ contact }: { readonly contact: Contact }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <section>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-heading font-medium">
            <bdi>{contact.name}</bdi>
          </p>
          {contact.headline === undefined ? null : (
            <p className="text-body text-ink-muted">
              <bdi>{contact.headline}</bdi>
            </p>
          )}
        </div>
        <ActionLink href={`${base}profile/contact`} icon={Pencil} name={t("profile.editContact")}>
          {t("profile.edit")}
        </ActionLink>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
        {facts(t, contact).map(([name, value]) => (
          <Fact key={name} name={name}>
            {value}
          </Fact>
        ))}
      </dl>
    </section>
  );
}

/** The quick way to a full profile while it is empty: the AI reads the CVs the person has. */
function FromCv() {
  const { t } = useTranslation();
  const { cvImport } = useFrameData();
  if (cvImport) return <ImportUnderWay status={cvImport} />;
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-body">{t("profile.fromCv")}</p>
      <p className="text-body">{t("cvBuild.offerCv")}</p>
      <div className="flex flex-wrap gap-2">
        <PageLink kind="main" size="usual" icon={FilePlus} to="cv/import" words={t("cvs.add")} />
        <BuildLink />
      </div>
    </div>
  );
}

const isEmpty = ({ contact, jobs }: ProfileData) => contact === undefined && jobs.length === 0;

/** The contact facts before the person gives any. */
function NoContact() {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <Section title={t("profile.contact")}>
      <p className="mt-1 text-body text-ink-muted">{t("profile.noContact")}</p>
      <Button
        icon={Plus}
        className="mt-3"
        onClick={() => {
          location.hash = `${base}profile/contact`;
        }}
      >
        {t("profile.addContact")}
      </Button>
    </Section>
  );
}

/**
 * One job, the work kept on the job itself, and its entries. Each entry carries the name a
 * tailored CV line cites it by.
 */
function JobEntries({ job }: { readonly job: Job }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base } = useFrameData();
  const shown = someYears(t, locale, job.from, job.to);
  return (
    <div className="mt-4">
      <div className="flex items-center gap-4">
        <h3
          data-entry={`${job.company} · ${job.role}`}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-body font-medium"
        >
          <bdi>{job.company}</bdi>
          <Dot />
          <bdi className="font-normal text-ink-muted">{job.role}</bdi>
          {shown === undefined ? null : (
            <>
              <Dot />
              <span className="font-normal text-ink-muted">{shown}</span>
            </>
          )}
        </h3>
        <ActionLink
          href={`${base}profile/${job.id}`}
          icon={Pencil}
          name={t("profile.editJob", { role: job.role, company: job.company })}
        >
          {t("profile.edit")}
        </ActionLink>
        <ActionLink
          href={`${base}profile/${job.id}/new`}
          icon={Plus}
          name={t("profile.addEntryTo", { company: job.company })}
        >
          {t("profile.addEntry")}
        </ActionLink>
      </div>
      {job.work === undefined && job.entries.length === 0 ? (
        <p className="mt-2 text-small text-ink-muted">{t("profile.noEntries")}</p>
      ) : (
        <Rows>
          <WorkItem job={job} />
          {job.entries.map((entry) => (
            <EntryItem key={entry.id} company={job.company} entry={entry} />
          ))}
        </Rows>
      )}
    </div>
  );
}

interface ProfileProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Undefined while the profile is read, when the page shows its header only. */
  readonly profile: ProfileData | undefined;
  /** Reads once more, once it could not be read. */
  readonly readAgain?: (() => Promise<void>) | undefined;
}

function Body({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  return (
    <>
      {isEmpty(profile) ? (
        <div className="flex flex-col gap-4">
          <p className="text-body text-ink-muted">{t("profile.intro")}</p>
          <FromCv />
        </div>
      ) : null}
      {profile.contact === undefined ? (
        <NoContact />
      ) : (
        <>
          <ContactFacts contact={profile.contact} />
          <PreferencesSection preferences={profile.preferences} />
        </>
      )}
      <Section title={t("profile.experience")}>
        {profile.jobs.length === 0 ? (
          <p className="mt-1 text-body text-ink-muted">{t("profile.noJobs")}</p>
        ) : (
          profile.jobs.map((job) => <JobEntries key={job.id} job={job} />)
        )}
      </Section>
      <MoreSections profile={profile} />
    </>
  );
}

/**
 * My profile: the person's verified facts. Every line of a tailored CV points to one of its
 * entries (README, Principles). A job comes first, and its entries are added under it.
 */
export function Profile({ route, state, profile, readAgain }: ProfileProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.profile")}>
          <Button
            // An empty profile fills fastest from a CV, which is its main action then.
            kind={profile !== undefined && isEmpty(profile) ? "quiet" : "main"}
            icon={Plus}
            onClick={() => {
              location.hash = `${base}profile/new-job`;
            }}
          >
            {t("profile.addJob")}
          </Button>
        </PageHeader>
        <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-6">
            {readAgain === undefined ? null : (
              <ReadFailed words={t("profile.readFailed")} again={readAgain} />
            )}
            {profile === undefined ? null : <Body profile={profile} />}
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
