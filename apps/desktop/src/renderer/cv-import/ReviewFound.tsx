import { Files, FileText, Pencil } from "lucide-react";
import { type ReactNode, useId } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type {
  ContactChoice,
  ImportReview,
  ReviewEntry,
  ReviewGroup,
} from "../../shared/import-review.ts";
import { useLanguage } from "../i18n.ts";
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
import type { Fields } from "../profile/form-values.ts";
import { FIELD } from "./view.ts";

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

/** The CV's language by name: English and Arabic from the message files, any other by its code. */
function cvLanguage(t: TFunction, code: string): string {
  return code === "en" || code === "ar" ? languageName(t, code) : code;
}

/** What the review's fields hold, how a change reaches the page, and each CV name left empty. */
interface FieldsProps {
  readonly fields: Fields;
  readonly change: (name: string, value: string) => void;
  readonly problems: Readonly<Record<string, "required">>;
}

interface CvToKeepProps extends FieldsProps {
  readonly cv: ImportReview["cvs"][number];
  readonly at: number;
}

/** A file the import keeps as a CV, with the name and title the agent read from it. */
function CvToKeep({ cv, at, fields, change, problems }: CvToKeepProps) {
  const { t } = useTranslation();
  const detail = t("import.cvFieldOf", { file: cv.file });
  const name = FIELD.cvName(at);
  const title = FIELD.cvTitle(at);
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4">
      <p className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
        <Icon icon={FileText} />
        <bdi className="min-w-0 truncate">{t("import.fromFile", { file: cv.file })}</bdi>
        <Dot />
        <span className="shrink-0">{cvLanguage(t, cv.language)}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={t("import.cvName")}
          detail={detail}
          defaultValue={fields(name)}
          onChange={(value) => change(name, value)}
          error={problems[name] === undefined ? undefined : t("form.required")}
        />
        <TextField
          label={t("import.cvTitle")}
          detail={detail}
          defaultValue={fields(title)}
          onChange={(value) => change(title, value)}
        />
      </div>
    </li>
  );
}

/** Where the agent found the entry: both files, merged into one, or one of them. */
function Source({ files }: { readonly files: readonly string[] }) {
  const { t } = useTranslation();
  const [only] = files;
  const both = files.length > 1 || only === undefined;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted">
      <Icon icon={both ? Files : FileText} />
      <bdi className="min-w-0 truncate">
        {both ? t("import.bothFiles") : t("import.onlyIn", { file: only })}
      </bdi>
    </span>
  );
}

interface FoundRowProps extends Omit<FieldsProps, "problems"> {
  readonly entry: ReviewEntry;
  /** The name the row shows: the entry's title, or for a new job's own lines, words about them. */
  readonly name: string;
  readonly editHref: string | undefined;
}

function FoundRow({ entry, name, editHref, fields, change }: FoundRowProps) {
  const { t } = useTranslation();
  const keep = FIELD.keep(entry.id);
  return (
    <li data-entry={name} className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body font-medium">
          <CheckboxField
            label={name}
            defaultChecked={fields(keep) === "on"}
            onCheckedChange={(checked) => change(keep, checked ? "on" : "")}
          />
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
          <Source files={entry.files} />
        </div>
      </div>
      {editHref === undefined ? null : (
        <a
          href={editHref}
          aria-label={t("profile.editEntry", { entry: name })}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small text-ink hover:bg-sunken ${FOCUS}`}
        >
          <Icon icon={Pencil} />
          {t("profile.edit")}
        </a>
      )}
    </li>
  );
}

/** The year of a month the files give, as YYYY or YYYY-MM. */
const yearOf = (month: string): number => Number(month.slice(0, 4));

/** The years of a job, from the months the files give, or nothing when they give no start. */
function JobYears({ group }: { readonly group: ReviewGroup }) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (group.from === null) return null;
  const to = group.to === null ? undefined : yearOf(group.to);
  return (
    <>
      <Dot />
      <span className="font-normal text-ink-muted">
        {years(t, language, yearOf(group.from), to)}
      </span>
    </>
  );
}

interface FoundJobProps extends Omit<FieldsProps, "problems"> {
  readonly group: ReviewGroup;
  readonly editHref: string | undefined;
}

/** A job's heading: where, the role, its years, and whether My profile holds it. */
function JobHeading({ group }: { readonly group: ReviewGroup }) {
  const { t } = useTranslation();
  return (
    <h3 className="flex flex-wrap items-center gap-x-2 text-body font-medium">
      <bdi>{group.org}</bdi>
      <Dot />
      <bdi className="font-normal text-ink-muted">{group.role}</bdi>
      <JobYears group={group} />
      <span className="ms-auto rounded-chip border border-line px-1.5 text-meta font-normal text-ink-muted">
        {group.known ? t("import.knownJob") : t("import.newJob")}
      </span>
    </h3>
  );
}

// An entry under no job has its organisation as its heading, or none when the files name none.
function GroupHeading({ group }: { readonly group: ReviewGroup }) {
  if (group.role !== "") return <JobHeading group={group} />;
  if (group.org === "") return null;
  return (
    <h3 className="text-body font-medium">
      <bdi>{group.org}</bdi>
    </h3>
  );
}

function FoundJobEntries({ group, ...rest }: FoundJobProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <GroupHeading group={group} />
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {group.entries.map((entry) => (
          <FoundRow
            key={entry.id}
            entry={entry}
            name={
              entry.type === "role" ? t("import.jobDetails", { role: group.role }) : entry.title
            }
            {...rest}
          />
        ))}
      </ul>
    </div>
  );
}

/** The label of a fact the files give differently, each by its whole key (rule 23). */
function useChoiceLabels(): Record<ContactChoice["field"], string> {
  const { t } = useTranslation();
  return {
    fullName: t("import.fullNameChoice"),
    email: t("import.emailChoice"),
    phone: t("import.phone"),
    location: t("import.locationChoice"),
  };
}

interface ContactChoiceProps extends Omit<FieldsProps, "problems"> {
  readonly choice: ContactChoice;
}

/** A fact the files give differently: the person knows which one to keep. */
function ContactChoiceField({ choice, fields, change }: ContactChoiceProps) {
  const labels = useChoiceLabels();
  const name = FIELD.contact(choice.field);
  return (
    <ChoiceGroup
      label={labels[choice.field]}
      value={fields(name)}
      onChange={(value) => change(name, value)}
      choices={choice.choices.map((given) => ({
        value: given,
        label: <bdi dir={choice.field === "phone" ? "ltr" : undefined}>{given}</bdi>,
      }))}
    />
  );
}

interface GroupsProps extends Omit<FieldsProps, "problems"> {
  readonly title: string;
  readonly groups: readonly ReviewGroup[];
  readonly editHref: string | undefined;
}

/** A section of found entries, each under its heading, or nothing when it has none. */
function Groups({ title, groups, ...rest }: GroupsProps) {
  if (groups.length === 0) return null;
  return (
    <Section title={title}>
      {groups.map((group) => (
        <FoundJobEntries key={`${group.org} ${group.role} ${group.from}`} group={group} {...rest} />
      ))}
    </Section>
  );
}

/** The person's name, asked for when no file and no profile gives it. */
function NameField({ fields, change, problems }: FieldsProps) {
  const { t } = useTranslation();
  return (
    <TextField
      label={t("contact.name")}
      description={t("import.nameMissing")}
      defaultValue={fields(FIELD.fullName)}
      onChange={(value) => change(FIELD.fullName, value)}
      error={problems[FIELD.fullName] === undefined ? undefined : t("form.required")}
    />
  );
}

/** What the review holds and asks. Until the review has Edit, it asks only for unticking. */
function FoundIntro({ editHref }: { readonly editHref: string | undefined }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body">
        {editHref === undefined ? t("import.foundUntick") : t("import.found")}
      </p>
      <p className="text-small text-ink-muted">{t("import.leftOut")}</p>
    </div>
  );
}

interface ReviewFoundProps extends FieldsProps {
  readonly review: ImportReview;
  /** Where an entry's Edit goes, or undefined while the review has no Edit. */
  readonly editHref: string | undefined;
}

/** What the agent found in the files, for the person to check before anything is saved. */
export function ReviewFound({ review, editHref, ...state }: ReviewFoundProps) {
  const { t } = useTranslation();
  const { fields, change } = state;
  return (
    <div className="flex flex-col gap-8">
      <FoundIntro editHref={editHref} />
      <Section title={t("import.cvs")}>
        <ul className="flex flex-col gap-3">
          {review.cvs.map((cv, at) => (
            <CvToKeep key={cv.file} cv={cv} at={at} {...state} />
          ))}
        </ul>
      </Section>
      {review.contact.length === 0 && !review.nameMissing ? null : (
        <Section title={t("profile.contact")}>
          {review.nameMissing ? <NameField {...state} /> : null}
          {review.contact.map((choice) => (
            <ContactChoiceField
              key={choice.field}
              choice={choice}
              fields={fields}
              change={change}
            />
          ))}
        </Section>
      )}
      <Groups
        title={t("profile.experience")}
        groups={review.groups.filter((group) => group.role !== "")}
        editHref={editHref}
        fields={fields}
        change={change}
      />
      <Groups
        title={t("import.otherEntries")}
        groups={review.groups.filter((group) => group.role === "")}
        editHref={editHref}
        fields={fields}
        change={change}
      />
      {review.newSkills.length === 0 ? null : (
        <Section title={t("import.newSkills")}>
          <ul className="flex flex-wrap gap-1">
            {review.newSkills.map((skill) => (
              <li
                key={skill}
                className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
              >
                <bdi>{skill}</bdi>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
