import type { TFunction } from "i18next";
import { type LucideIcon, Pencil, Plus } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Contact, Entry, Job, Profile as ProfileData } from "../../shared/profile.ts";
import type { Language } from "../../shared/settings.ts";
import { Button, ContentText, Dot, FOCUS, Icon, PageHeader } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";

/** When a job ran, such as "2019 to 2022", or "2022 to now" for the job the person holds. */
export function years(t: TFunction, language: Language, from: number, to?: number): string {
  if (to === undefined) return t("profile.toNow", { from: year(from, language) });
  return t("profile.years", { from: year(from, language), to: year(to, language) });
}

interface ActionLinkProps {
  readonly href: string;
  readonly icon: LucideIcon;
  /** The name read aloud, which says what the action works on. */
  readonly name: string;
  readonly children: ReactNode;
}

/** A small action beside what it changes, such as an entry's Edit. */
function ActionLink({ href, icon, name, children }: ActionLinkProps) {
  return (
    <a
      href={href}
      aria-label={name}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small font-normal text-ink hover:bg-sunken ${FOCUS}`}
    >
      <Icon icon={icon} />
      {children}
    </a>
  );
}

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-small text-ink-muted">{name}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  );
}

/** A fact of several lines, such as the languages, one line each. */
function Lines({ lines, dir }: { readonly lines: readonly string[]; readonly dir?: "ltr" }) {
  return (
    <ul>
      {lines.map((line) => (
        <li key={line}>
          <bdi dir={dir}>{line}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** Each fact the person gave, in this order. A fact they did not give is left out. */
function facts(t: TFunction, contact: Contact): readonly [string, ReactNode][] {
  const all: [string, ReactNode | undefined][] = [
    [t("profile.email"), contact.email && <bdi dir="ltr">{contact.email}</bdi>],
    [t("profile.phone"), contact.phone && <bdi dir="ltr">{contact.phone}</bdi>],
    [t("profile.place"), contact.place && <bdi>{contact.place}</bdi>],
    [t("profile.links"), contact.links.length > 0 && <Lines lines={contact.links} dir="ltr" />],
    [
      t("profile.rightToWork"),
      contact.rightToWork.length > 0 && <Lines lines={contact.rightToWork} />,
    ],
    [t("profile.notice"), contact.notice && <bdi>{contact.notice}</bdi>],
    [t("profile.languages"), contact.languages.length > 0 && <Lines lines={contact.languages} />],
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

function Chips({ names }: { readonly names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {names.map((name) => (
        <li key={name} className="rounded-chip border border-line px-1.5 text-meta text-ink-muted">
          <bdi>{name}</bdi>
        </li>
      ))}
    </ul>
  );
}

function EntryItem({ company, entry }: { readonly company: string; readonly entry: Entry }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <li data-entry={`${company} · ${entry.name}`} className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-medium">
          <bdi>{entry.name}</bdi>
        </p>
        <ContentText className="text-small text-ink-muted">{entry.text}</ContentText>
        <Chips names={entry.skills} />
      </div>
      <ActionLink
        href={`${base}profile/${entry.id}`}
        icon={Pencil}
        name={t("profile.editEntry", { entry: entry.name })}
      >
        {t("profile.edit")}
      </ActionLink>
    </li>
  );
}

/** One job and its entries. Each entry carries the name a tailored CV line cites it by. */
function JobEntries({ job }: { readonly job: Job }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { base } = useFrameData();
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
          {job.from === undefined ? null : (
            <>
              <Dot />
              <span className="font-normal text-ink-muted">
                {years(t, language, job.from, job.to)}
              </span>
            </>
          )}
        </h3>
        <ActionLink
          href={`${base}profile/${job.id}/new`}
          icon={Plus}
          name={t("profile.addEntryTo", { company: job.company })}
        >
          {t("profile.addEntry")}
        </ActionLink>
      </div>
      {job.entries.length === 0 ? (
        <p className="mt-2 text-small text-ink-muted">{t("profile.noEntries")}</p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
          {job.entries.map((entry) => (
            <EntryItem key={entry.id} company={job.company} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-heading font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Education and skills, each left out while it is empty. */
function StudiesAndSkills({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <>
      {profile.studies.length === 0 ? null : (
        <Section title={t("profile.education")}>
          <ul className="mt-2 flex flex-col gap-1">
            {profile.studies.map((study) => (
              <li key={study.what} className="flex flex-wrap items-center gap-x-2 text-body">
                <bdi>{study.what}</bdi>
                <Dot />
                <bdi className="text-ink-muted">{study.where}</bdi>
                <Dot />
                <span className="text-ink-muted">{years(t, language, study.from, study.to)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {profile.skills.length === 0 ? null : (
        <Section title={t("profile.skills")}>
          <div className="mt-2">
            <Chips names={profile.skills} />
          </div>
        </Section>
      )}
    </>
  );
}

interface ProfileProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Undefined while the profile is read, when the page shows its header only. */
  readonly profile: ProfileData | undefined;
  /** The profile could not be read. */
  readonly readFailed?: boolean;
}

function Body({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  const empty = profile.contact === undefined && profile.jobs.length === 0;
  return (
    <>
      {empty ? <p className="text-body text-ink-muted">{t("profile.intro")}</p> : null}
      {profile.contact === undefined ? <NoContact /> : <ContactFacts contact={profile.contact} />}
      <Section title={t("profile.experience")}>
        {profile.jobs.length === 0 ? (
          <p className="mt-1 text-body text-ink-muted">{t("profile.noJobs")}</p>
        ) : (
          profile.jobs.map((job) => <JobEntries key={job.id} job={job} />)
        )}
      </Section>
      <StudiesAndSkills profile={profile} />
    </>
  );
}

/**
 * My profile: the person's verified facts. Every line of a tailored CV points to one of its
 * entries (README, Principles). A job comes first, and its entries are added under it.
 */
export function Profile({ route, state, profile, readFailed = false }: ProfileProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.profile")}>
          <Button
            kind="main"
            icon={Plus}
            onClick={() => {
              location.hash = `${base}profile/new-job`;
            }}
          >
            {t("profile.addJob")}
          </Button>
        </PageHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-6">
            {readFailed ? (
              <p role="alert" className="text-body text-danger">
                {t("profile.readFailed")}
              </p>
            ) : null}
            {profile === undefined ? null : <Body profile={profile} />}
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
