import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import type {
  ContactChoice,
  ImportReview,
  ReviewEntry,
  ReviewGroup,
} from "../../shared/import-review.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import { someYears } from "../profile/parts.tsx";
import { ChoiceGroup, ContentText, Dot, TextField } from "@applycalm/ui";
import type { Fields } from "@applycalm/core/profile-forms";
import { jobEnd, useJobTime } from "./EntryDates.tsx";
import { type EntryEditing, FoundRow } from "./FoundRow.tsx";
import { FIELD } from "../../shared/import-fields.ts";
import type { ProblemsByField } from "./live.ts";
import { isolated, listed, year } from "../format.ts";
import { NoCvFrom } from "./NoCvFrom.tsx";
import { useProblemWords } from "./problem-words.ts";
import { SourceIcon } from "./ReadingFiles.tsx";
import { StartOver } from "./StartOver.tsx";
import type { GivenKind } from "./view.ts";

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
  readonly given: GivenKind | undefined;
  readonly cv: ImportReview["cvs"][number];
  readonly at: number;
}

/** A file the import keeps as a CV, with the name and title the agent read from it. */
function CvToKeep({ cv, at, given, fields, change, problems }: CvToKeepProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const wordsOf = useProblemWords();
  const detail = t("import.cvFieldOf", { file: cv.file });
  const name = FIELD.cvName(at);
  const title = FIELD.cvTitle(at);
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4">
      <p className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
        <SourceIcon given={given} />
        <bdi className="min-w-0 truncate">{t("import.fromFile", { file: cv.file })}</bdi>
        <Dot />
        <span className="shrink-0">{nameOfLanguage(cv.language, language)}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={t("import.cvName")}
          detail={detail}
          {...(given ? { description: t("cvs.nameHint") } : {})}
          defaultValue={fields(name)}
          onChange={(value) => change(name, value)}
          error={wordsOf(problems[name])}
        />
        <TextField
          label={t("import.cvTitle")}
          detail={detail}
          {...(given ? { description: t("import.given.titleHint") } : {})}
          defaultValue={fields(title)}
          onChange={(value) => change(title, value)}
          error={wordsOf(problems[title])}
        />
      </div>
      {cv.summary === undefined ? null : (
        <div className="flex flex-col gap-1">
          <p className="text-small text-ink-muted">{t("import.given.summary")}</p>
          <ContentText className="text-body wrap-anywhere">{cv.summary}</ContentText>
        </div>
      )}
    </li>
  );
}

/** The year of a month the files give, as YYYY or YYYY-MM. */
const yearOf = (month: string): number => Number(month.slice(0, 4));

/** The years of a job, from the months the files give: its end alone with no start, or none. */
function JobYears({ group, fields }: Omit<HeadingProps, "given">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const end = jobEnd(group, fields);
  const [from, to] = [group.from, end].map((month) => (month ? yearOf(month) : undefined));
  // Until the person gives the end they are asked for, the job runs neither to it nor to now.
  const isAsked = from !== undefined && end === undefined;
  const shown = isAsked ? year(from, locale) : someYears(t, locale, from, to);
  if (shown === undefined) return null;
  return (
    <>
      <Dot />
      <span className="font-normal text-ink-muted">{shown}</span>
    </>
  );
}

interface HeadingProps {
  readonly group: ReviewGroup;
  readonly given: GivenKind | undefined;
  readonly fields: Fields;
}

interface FoundJobProps extends FieldsProps {
  readonly given: GivenKind | undefined;
  readonly group: ReviewGroup;
  readonly editing: EntryEditing;
}

/** When a job ran, with the months that are saved, which a CV built with the agent shows. */
function JobMonths({ group, fields }: Omit<HeadingProps, "given">) {
  const shown = useJobTime(group, fields);
  if (shown === undefined) return null;
  return (
    <>
      <Dot />
      <span className="font-normal text-ink-muted">{shown}</span>
    </>
  );
}

/** A job's heading: where, the role, its years, and whether My profile holds it. */
function JobHeading({ group, given, fields }: HeadingProps) {
  const { t } = useTranslation();
  return (
    <h3 className="flex flex-wrap items-center gap-x-2 text-body font-medium">
      <bdi>{group.org}</bdi>
      <Dot />
      <bdi className="font-normal text-ink-muted">{group.role}</bdi>
      {given ? <JobMonths {...{ group, fields }} /> : <JobYears {...{ group, fields }} />}
      <span className="ms-auto rounded-chip border border-line px-1.5 text-meta font-normal text-ink-muted">
        {group.known ? t("import.knownJob") : t("import.newJob")}
      </span>
    </h3>
  );
}

// An entry under no job has its organisation as its heading, or none when the files name none.
function GroupHeading(props: HeadingProps) {
  const { group } = props;
  if (group.role !== "") return <JobHeading {...props} />;
  if (group.org === "") return null;
  return (
    <h3 className="text-body font-medium">
      <bdi>{group.org}</bdi>
    </h3>
  );
}

/** Whether the person left out a job of their CV and kept something under it. */
const isJobOnly = ({ group: { entries, known }, given, fields }: FoundJobProps): boolean => {
  const isKept = ({ id }: ReviewEntry) => fields(FIELD.keep(id)) === "on";
  const own = entries.find(({ type }) => type === "role");
  return Boolean(given) && !known && own !== undefined && !isKept(own) && entries.some(isKept);
};

function FoundJobEntries(props: FoundJobProps) {
  const { group, ...rest } = props;
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <GroupHeading group={group} given={rest.given} fields={rest.fields} />
      {group.keptOut ? (
        <p className="text-small text-pretty text-ink-muted">{t("import.given.keptOut")}</p>
      ) : null}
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
      {isJobOnly(props) ? (
        <p role="status" className="text-small text-ink-muted">
          {t("import.given.jobOnly")}
        </p>
      ) : null}
    </div>
  );
}

/** The label of a fact with more than one value, each by its whole key (rule 23). */
function useChoiceLabels(given: boolean): Record<ContactChoice["field"], string> {
  const { t } = useTranslation();
  if (given)
    return {
      fullName: t("import.given.fullName"),
      email: t("import.given.email"),
      phone: t("import.given.phone"),
      location: t("import.given.location"),
    };
  return {
    fullName: t("import.fullNameChoice"),
    email: t("import.emailChoice"),
    phone: t("import.phone"),
    location: t("import.locationChoice"),
  };
}

interface ContactChoiceProps extends Omit<FieldsProps, "problems"> {
  readonly choice: ContactChoice;
  readonly given: GivenKind | undefined;
}

/** A fact the files, or a file and My profile, give differently: the person knows which one to keep. */
function ContactChoiceField({ choice, given: from, fields, change }: ContactChoiceProps) {
  const { t } = useTranslation();
  const labels = useChoiceLabels(from !== undefined);
  const name = FIELD.contact(choice.field);
  return (
    <ChoiceGroup
      label={labels[choice.field]}
      value={fields(name)}
      onChange={(value) => change(name, value)}
      choices={choice.choices.map((given) => ({
        value: given,
        label:
          given === "" ? (
            t("import.given.leaveOut")
          ) : (
            <bdi dir={choice.field === "phone" ? "ltr" : undefined}>{given}</bdi>
          ),
      }))}
    />
  );
}

interface GroupsProps extends FieldsProps {
  readonly given: GivenKind | undefined;
  readonly title: string;
  readonly groups: readonly ReviewGroup[];
  readonly editing: EntryEditing;
}

/** A section of found entries, each under its heading, or nothing when it has none. */
function Groups({ title, groups, ...rest }: GroupsProps) {
  if (groups.length === 0) return null;
  return (
    <Section title={title}>
      {groups.map((group, at) => (
        <FoundJobEntries
          // Two jobs of a file may both have no entries, so the place tells them apart.
          key={[at, ...group.entries.map(({ id }) => id)].join(" ")}
          group={group}
          {...rest}
        />
      ))}
    </Section>
  );
}

/** The person's name, asked for when no file and no profile gives it. */
function NameField({ given, fields, change, problems }: FieldsProps & Pick<GroupsProps, "given">) {
  const { t } = useTranslation();
  const wordsOf = useProblemWords();
  return (
    <TextField
      label={t("contact.name")}
      description={given ? t("import.given.nameMissing") : t("import.nameMissing")}
      defaultValue={fields(FIELD.fullName)}
      onChange={(value) => change(FIELD.fullName, value)}
      error={wordsOf(problems[FIELD.fullName])}
    />
  );
}

type IntroProps = Pick<ReviewFoundProps, "review" | "startOver" | "saving" | "given">;

/** What the review holds and asks of the person, and the way back to the files. */
function FoundIntro({ review, startOver, saving, given }: IntroProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { unsaid = [], cvs } = review;
  const again = { title: t("import.given.startOverTitle"), body: t("import.given.startOverBody") };
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body">
        {given ? t("import.given.found") : t("import.found")}
        {given && cvs.length === 0 ? ` ${t("import.given.joins")}` : null}
      </p>
      <p className="text-small text-ink-muted">
        {given ? t("import.given.held") : t("import.leftOut")}
      </p>
      {unsaid.length === 0 ? null : (
        <p data-part="unsaid" className="text-small text-pretty wrap-anywhere">
          {t("import.given.unsaid", {
            parts: listed(
              unsaid.map((part) => isolated(part.replace(/[.。؟?!]+$/u, ""))),
              language,
            ),
          })}
        </p>
      )}
      <div className="mt-2 flex items-start gap-3">
        <p className="min-w-0 flex-1 text-small text-pretty text-ink-muted">
          {given ? t("import.given.keptHere") : t("import.keptHere")}
        </p>
        <StartOver held={saving} startOver={startOver} words={given && again} />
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
  /** For a CV built with the agent, what it was made from. */
  readonly given?: GivenKind | undefined;
}

/** The skills no entry of My profile names yet, or nothing without one. */
function NewSkills({ skills }: { readonly skills: readonly string[] }) {
  const { t } = useTranslation();
  if (skills.length === 0) return null;
  return (
    <Section title={t("import.newSkills")}>
      <ul className="flex flex-wrap gap-1">
        {skills.map((skill) => (
          <li
            key={skill}
            className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
          >
            <bdi>{skill}</bdi>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** What the agent found in the files, for the person to check before anything is saved. */
export function ReviewFound(props: ReviewFoundProps) {
  const { review, leftOut, editing, startOver, saving, given, ...state } = props;
  const { t } = useTranslation();
  const { fields, change } = state;
  return (
    <div className="flex flex-col gap-8">
      <FoundIntro {...{ review, startOver, saving, given }} />
      {review.cvs.length === 0 && given ? null : (
        <Section title={given ? t("import.given.cv") : t("import.cvs")}>
          <ul className="flex flex-col gap-3">
            {review.cvs.map((cv, at) => (
              <CvToKeep key={cv.file} cv={cv} at={at} given={given} {...state} />
            ))}
          </ul>
          <NoCvFrom files={leftOut} />
          {given ? null : (
            <p className="text-small text-pretty text-ink-muted">{t("import.cvsKeepFile")}</p>
          )}
        </Section>
      )}
      {review.contact.length === 0 && !review.nameMissing ? null : (
        <Section title={t("profile.contact")}>
          {review.nameMissing ? <NameField given={given} {...state} /> : null}
          {review.contact.map((choice) => (
            <ContactChoiceField
              key={choice.field}
              choice={choice}
              given={given}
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
        given={given}
        {...state}
      />
      <Groups
        title={given ? t("import.given.others") : t("import.otherEntries")}
        groups={review.groups.filter((group) => group.role === "")}
        editing={editing}
        given={given}
        {...state}
      />
      <NewSkills skills={review.newSkills} />
    </div>
  );
}
