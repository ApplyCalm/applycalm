import { Files, FileText, Pencil } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../i18n.ts";
import {
  FOUND_CVS,
  FOUND_JOBS,
  FOUND_SKILLS,
  type FoundCv,
  type FoundEntry,
  type FoundJob,
  PHONES,
} from "../preview/data/import.ts";
import { years } from "../profile/Profile.tsx";
import { languageName } from "../workspace/words.ts";
import {
  CheckboxField,
  ChoiceGroup,
  ContentText,
  Dot,
  FOCUS,
  Icon,
  TextField,
} from "@applycalm/ui";

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-heading font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A file the import keeps as a CV, with the name and title the agent read from it. */
function CvToKeep({ cv }: { readonly cv: FoundCv }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4">
      <p className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
        <Icon icon={FileText} />
        <bdi className="min-w-0 truncate">{t("import.fromFile", { file: cv.file })}</bdi>
        <Dot />
        <span className="shrink-0">{languageName(t, cv.language)}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t("import.cvName")} defaultValue={cv.name} />
        <TextField label={t("import.cvTitle")} defaultValue={cv.headline} />
      </div>
    </li>
  );
}

/** Where the agent found the entry: both files, merged into one, or one of them. */
function Source({ entry }: { readonly entry: FoundEntry }) {
  const { t } = useTranslation();
  const [only] = entry.files;
  const both = entry.files.length > 1 || only === undefined;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted">
      <Icon icon={both ? Files : FileText} />
      <bdi className="min-w-0 truncate">
        {both ? t("import.bothFiles") : t("import.onlyIn", { file: only })}
      </bdi>
    </span>
  );
}

function FoundRow({ entry }: { readonly entry: FoundEntry }) {
  const { t } = useTranslation();
  return (
    <li data-entry={entry.name} className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body font-medium">
          <CheckboxField label={entry.name} defaultChecked />
        </span>
        <div className="flex flex-col gap-1 ps-6">
          <ContentText className="text-small text-ink-muted">{entry.text}</ContentText>
          <ul className="flex flex-wrap gap-1">
            {entry.skills.map((skill) => (
              <li
                key={skill}
                className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
              >
                <bdi>{skill}</bdi>
              </li>
            ))}
          </ul>
          <Source entry={entry} />
        </div>
      </div>
      <a
        href="#preview/cv/import/review"
        aria-label={t("profile.editEntry", { entry: entry.name })}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small text-ink hover:bg-sunken ${FOCUS}`}
      >
        <Icon icon={Pencil} />
        {t("profile.edit")}
      </a>
    </li>
  );
}

function FoundJobEntries({ job }: { readonly job: FoundJob }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div className="flex flex-col gap-2">
      <h3 className="flex flex-wrap items-center gap-x-2 text-body font-medium">
        <bdi>{job.company}</bdi>
        <Dot />
        <bdi className="font-normal text-ink-muted">{job.role}</bdi>
        <Dot />
        <span className="font-normal text-ink-muted">{years(t, language, job.from, job.to)}</span>
        <span className="ms-auto rounded-chip border border-line px-1.5 text-meta font-normal text-ink-muted">
          {job.known ? t("import.knownJob") : t("import.newJob")}
        </span>
      </h3>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {job.details === undefined ? null : (
          <FoundRow entry={{ ...job.details, name: t("import.jobDetails", { role: job.role }) }} />
        )}
        {job.entries.map((entry) => (
          <FoundRow key={entry.id} entry={entry} />
        ))}
      </ul>
    </div>
  );
}

/** The phone the two files give differently: the person knows which one to keep. */
function PhoneChoice() {
  const { t } = useTranslation();
  const [phone, setPhone] = useState(PHONES[0] ?? "");
  return (
    <ChoiceGroup
      label={t("import.phone")}
      value={phone}
      onChange={setPhone}
      choices={PHONES.map((value) => ({ value, label: <bdi dir="ltr">{value}</bdi> }))}
    />
  );
}

/** What the agent found in the files, for the person to check before anything is saved. */
export function ReviewFound() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <p className="text-body">{t("import.found")}</p>
        <p className="text-small text-ink-muted">{t("import.leftOut")}</p>
      </div>
      <Section title={t("import.cvs")}>
        <ul className="flex flex-col gap-3">
          {FOUND_CVS.map((cv) => (
            <CvToKeep key={cv.file} cv={cv} />
          ))}
        </ul>
      </Section>
      <Section title={t("profile.contact")}>
        <PhoneChoice />
      </Section>
      <Section title={t("profile.experience")}>
        {FOUND_JOBS.map((job) => (
          <FoundJobEntries key={job.company} job={job} />
        ))}
      </Section>
      <Section title={t("import.newSkills")}>
        <ul className="flex flex-wrap gap-1">
          {FOUND_SKILLS.map((skill) => (
            <li
              key={skill}
              className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
            >
              <bdi>{skill}</bdi>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
