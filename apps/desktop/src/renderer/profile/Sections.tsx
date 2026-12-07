// My profile's sections after Experience: entries under no job, education, certifications, skills.
import { Pencil, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { isolated, year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Entry, Job, Profile as ProfileData } from "../../shared/profile.ts";
import { ContentText, Dot } from "@applycalm/ui";
import { ActionLink, Chips, Rows, Section, someYears } from "./parts.tsx";

interface EntryItemProps {
  readonly company: string;
  readonly entry: Entry;
  /** The company, shown beside the name of an entry under no job. */
  readonly showCompany?: boolean;
}

/** One entry, with its text and skills. It carries the name a tailored CV line cites it by. */
export function EntryItem({ company, entry, showCompany = false }: EntryItemProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <li data-entry={`${company} · ${entry.name}`} className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-2 text-body">
          <bdi className="font-medium">{entry.name}</bdi>
          {showCompany ? (
            <>
              <Dot />
              <bdi className="text-ink-muted">{company}</bdi>
            </>
          ) : null}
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

/** The lines and skills an import kept on the job itself, first among the job's rows. */
export function WorkItem({ job }: { readonly job: Job }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  if (job.work === undefined) return null;
  const { text, skills } = job.work;
  return (
    <li data-part="work" className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-medium">{t("profile.workAs", { role: isolated(job.role) })}</p>
        {text === "" ? null : (
          <ContentText className="text-small text-ink-muted">{text}</ContentText>
        )}
        <Chips names={skills} />
      </div>
      <ActionLink
        href={`${base}profile/${job.id}/work`}
        icon={Pencil}
        name={t("profile.editWork", { role: job.role, company: job.company })}
      >
        {t("profile.edit")}
      </ActionLink>
    </li>
  );
}

interface RowItemProps {
  readonly id: string;
  readonly name: string;
  /** What follows the name on its line, such as the school and the years. */
  readonly details: readonly (string | undefined)[];
}

/** A study or a certification: one line, and its Edit. */
function RowItem({ id, name, details }: RowItemProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const shown = details.filter((detail) => detail !== undefined && detail !== "");
  return (
    <li data-entry={name} className="flex items-center gap-4 px-4 py-2">
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-body">
        <bdi className="font-medium">{name}</bdi>
        {shown.map((detail) => (
          <span key={detail} className="contents">
            <Dot />
            <bdi className="text-ink-muted">{detail}</bdi>
          </span>
        ))}
      </p>
      <ActionLink
        href={`${base}profile/${id}`}
        icon={Pencil}
        name={t("profile.editEntry", { entry: name })}
      >
        {t("profile.edit")}
      </ActionLink>
    </li>
  );
}

/** An Add at the end of a section's heading. */
function AddLink({ path, label }: { readonly path: string; readonly label: string }) {
  const { base } = useFrameData();
  return (
    <ActionLink href={`${base}profile/${path}`} icon={Plus} name={label}>
      {label}
    </ActionLink>
  );
}

/** What an import saved at a company with no job here. Left out while there is none. */
function OtherEntries({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  if (profile.others.length === 0) return null;
  return (
    <Section title={t("profile.otherEntries")}>
      <Rows>
        {profile.others.map((entry) => (
          <EntryItem key={entry.id} company={entry.company} entry={entry} showCompany />
        ))}
      </Rows>
    </Section>
  );
}

function Studies({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Section
      title={t("profile.education")}
      action={<AddLink path="new-study" label={t("profile.addStudy")} />}
    >
      {profile.studies.length === 0 ? (
        <p className="mt-1 text-body text-ink-muted">{t("profile.noStudies")}</p>
      ) : (
        <Rows>
          {profile.studies.map((study) => (
            <RowItem
              key={study.id}
              id={study.id}
              name={study.what}
              details={[study.where, someYears(t, language, study.from, study.to)]}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

function Certifications({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Section
      title={t("profile.certifications")}
      action={<AddLink path="new-certification" label={t("profile.addCertification")} />}
    >
      {profile.certifications.length === 0 ? (
        <p className="mt-1 text-body text-ink-muted">{t("profile.noCertifications")}</p>
      ) : (
        <Rows>
          {profile.certifications.map((found) => (
            <RowItem
              key={found.id}
              id={found.id}
              name={found.name}
              details={[
                found.issuer,
                found.year === undefined ? undefined : year(found.year, language),
              ]}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

/** The sections under Experience: work under no job beside it, then education, then skills. */
export function MoreSections({ profile }: { readonly profile: ProfileData }) {
  const { t } = useTranslation();
  return (
    <>
      <OtherEntries profile={profile} />
      <Studies profile={profile} />
      <Certifications profile={profile} />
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
