import { FileText } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import type { ContactChoice, ImportReview, ReviewGroup } from "../../shared/import-review.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { someYears } from "../profile/parts.tsx";
import { ChoiceGroup, Dot, Icon, PAGE_ICON, TextField } from "@applycalm/ui";
import type { Fields } from "@applycalm/core/profile-forms";
import { type EntryEditing, FoundRow } from "./FoundRow.tsx";
import { FIELD } from "../../shared/import-fields.ts";
import type { ProblemsByField } from "./live.ts";
import { NoCvFrom } from "./NoCvFrom.tsx";
import { useProblemWords } from "./problem-words.ts";
import { StartOver } from "./StartOver.tsx";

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

/** What the review's fields hold, how a change reaches the page, and what Save cannot take. */
interface FieldsProps {
  readonly fields: Fields;
  readonly change: (name: string, value: string) => void;
  readonly problems: ProblemsByField;
}

interface CvToKeepProps extends FieldsProps {
  readonly cv: ImportReview["cvs"][number];
  readonly at: number;
}

/** A file the import keeps as a CV, with the name and title the agent read from it. */
function CvToKeep({ cv, at, fields, change, problems }: CvToKeepProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const wordsOf = useProblemWords();
  const detail = t("import.cvFieldOf", { file: cv.file });
  const name = FIELD.cvName(at);
  const title = FIELD.cvTitle(at);
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4">
      <p className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
        <Icon icon={FileText} className={PAGE_ICON.pink} />
        <bdi className="min-w-0 truncate">{t("import.fromFile", { file: cv.file })}</bdi>
        <Dot />
        <span className="shrink-0">{nameOfLanguage(cv.language, language)}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={t("import.cvName")}
          detail={detail}
          defaultValue={fields(name)}
          onChange={(value) => change(name, value)}
          error={wordsOf(problems[name])}
        />
        <TextField
          label={t("import.cvTitle")}
          detail={detail}
          defaultValue={fields(title)}
          onChange={(value) => change(title, value)}
          error={wordsOf(problems[title])}
        />
      </div>
    </li>
  );
}

/** The year of a month the files give, as YYYY or YYYY-MM. */
const yearOf = (month: string): number => Number(month.slice(0, 4));

/** The years of a job, from the months the files give: its end alone with no start, or none. */
function JobYears({ group }: { readonly group: ReviewGroup }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [from, to] = [group.from, group.to].map((month) =>
    month === null ? undefined : yearOf(month),
  );
  const shown = someYears(t, locale, from, to);
  if (shown === undefined) return null;
  return (
    <>
      <Dot />
      <span className="font-normal text-ink-muted">{shown}</span>
    </>
  );
}

interface FoundJobProps extends FieldsProps {
  readonly group: ReviewGroup;
  readonly editing: EntryEditing;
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
              entry.type === "role"
                ? t("import.jobDetails", { role: group.role })
                : rest.fields(FIELD.entryName(entry.id))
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

interface GroupsProps extends FieldsProps {
  readonly title: string;
  readonly groups: readonly ReviewGroup[];
  readonly editing: EntryEditing;
}

/** A section of found entries, each under its heading, or nothing when it has none. */
function Groups({ title, groups, ...rest }: GroupsProps) {
  if (groups.length === 0) return null;
  return (
    <Section title={title}>
      {groups.map((group) => (
        <FoundJobEntries
          key={`${group.org} ${group.role} ${group.from} ${group.to}`}
          group={group}
          {...rest}
        />
      ))}
    </Section>
  );
}

/** The person's name, asked for when no file and no profile gives it. */
function NameField({ fields, change, problems }: FieldsProps) {
  const { t } = useTranslation();
  const wordsOf = useProblemWords();
  return (
    <TextField
      label={t("contact.name")}
      description={t("import.nameMissing")}
      defaultValue={fields(FIELD.fullName)}
      onChange={(value) => change(FIELD.fullName, value)}
      error={wordsOf(problems[FIELD.fullName])}
    />
  );
}

/** What the review holds and asks of the person, and the way back to the files. */
function FoundIntro({ startOver, saving }: Pick<ReviewFoundProps, "startOver" | "saving">) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body">{t("import.found")}</p>
      <p className="text-small text-ink-muted">{t("import.leftOut")}</p>
      <div className="mt-2 flex items-start gap-3">
        <p className="min-w-0 flex-1 text-small text-pretty text-ink-muted">
          {t("import.keptHere")}
        </p>
        <StartOver held={saving} startOver={startOver} />
      </div>
    </div>
  );
}

interface ReviewFoundProps extends FieldsProps {
  readonly review: ImportReview;
  /** The names of the files no CV came from. */
  readonly leftOut: readonly string[];
  /** Which entry is open for editing, and how one opens. */
  readonly editing: EntryEditing;
  readonly startOver: (() => void) | undefined;
  /** Save is under way. */
  readonly saving: boolean;
}

/** What the agent found in the files, for the person to check before anything is saved. */
export function ReviewFound(props: ReviewFoundProps) {
  const { review, leftOut, editing, startOver, saving, ...state } = props;
  const { t } = useTranslation();
  const { fields, change } = state;
  return (
    <div className="flex flex-col gap-8">
      <FoundIntro startOver={startOver} saving={saving} />
      <Section title={t("import.cvs")}>
        <ul className="flex flex-col gap-3">
          {review.cvs.map((cv, at) => (
            <CvToKeep key={cv.file} cv={cv} at={at} {...state} />
          ))}
        </ul>
        <NoCvFrom files={leftOut} />
        <p className="text-small text-pretty text-ink-muted">{t("import.cvsKeepFile")}</p>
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
        editing={editing}
        {...state}
      />
      <Groups
        title={t("import.otherEntries")}
        groups={review.groups.filter((group) => group.role === "")}
        editing={editing}
        {...state}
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
