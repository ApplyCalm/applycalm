import { Check, Files, FileText, Pencil } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ReviewEntry } from "../../shared/import-review.ts";
import { type Fields, linesOf, skillsKept } from "@applycalm/core/profile-forms";
import {
  Button,
  CheckboxField,
  ChoiceGroup,
  ContentText,
  Icon,
  PAGE_ICON,
  TextField,
} from "@applycalm/ui";
import { FIELD } from "../../shared/import-fields.ts";
import { EntryDates } from "./EntryDates.tsx";
import { agentsEnd, endCheck, type ProblemsByField } from "./live.ts";
import { useProblemWords } from "./problem-words.ts";
import { count, isolated, listed, monthYear, year } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { SourceIcon } from "./ReadingFiles.tsx";
import { type GivenKind, sourceOf } from "./view.ts";

/** Which found entry is open for editing, and how one opens, or all close with undefined. */
export interface EntryEditing {
  readonly open: string | undefined;
  readonly toggle: (id: string | undefined) => void;
}

/** What the review's fields hold, and how a change reaches the page. */
export interface RowFields {
  readonly fields: Fields;
  readonly change: (name: string, value: string) => void;
}

interface SourceProps {
  readonly files: readonly string[];
  /** For a CV built with the agent, what it was made from. */
  readonly given: GivenKind | undefined;
}

/** Where the agent found the entry: the files it is merged from, one file, or no word. */
function Source({ files: found, given }: SourceProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  // The agent may name one file twice, which is still one source.
  const files = [...new Set(found)];
  const source = sourceOf(files);
  if (source === undefined) return null;
  const both = "both" in source;
  const names = listed(files.map(isolated), language);
  const where = both
    ? t("import.inFiles", { count: files.length, n: count(files.length, locale), files: names })
    : t("import.onlyIn", { file: isolated(source.only) });
  const words = given ? t("import.given.from", { file: names }) : where;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-small text-ink-muted">
      {given ? (
        <SourceIcon given={given} />
      ) : (
        <Icon icon={both ? Files : FileText} className={PAGE_ICON.pink} />
      )}
      <bdi className="min-w-0 truncate">{words}</bdi>
    </span>
  );
}

interface EntryFactsProps {
  readonly entry: ReviewEntry;
  readonly fields: Fields;
  readonly given: GivenKind | undefined;
}

/** The entry's lines and skills, as the person left them. */
function EntryFacts({ entry, fields, given }: EntryFactsProps) {
  const text = fields(FIELD.entryText(entry.id));
  // The name of what the agent adds to a job is its first line, which stands over these already.
  const own = linesOf(text).filter((line) => line !== fields(FIELD.entryName(entry.id)).trim());
  return (
    <>
      {given ? (
        own.map((line, at) => (
          <ContentText key={`${at} ${line}`} className="text-small text-ink-muted">
            {line}
          </ContentText>
        ))
      ) : (
        <ContentText className="text-small text-ink-muted">{text}</ContentText>
      )}
      <ul className="flex flex-wrap gap-1">
        {skillsKept(fields(FIELD.entrySkills(entry.id)), entry.skills).map((skill, at) => (
          // A person may write one skill twice, so its place keeps each key apart.
          <li
            key={`${at} ${skill}`}
            className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
          >
            <bdi>{skill}</bdi>
          </li>
        ))}
      </ul>
    </>
  );
}

type EndAskedProps = Pick<FoundRowProps, "entry" | "problems" | "fields" | "change">;

/** Asks when an entry ended whose end the page or the answers don't write, or write before its start. */
function EndAsked({ entry, problems, fields, change }: EndAskedProps) {
  const { id, askedEnd } = entry;
  const { t } = useTranslation();
  const locale = useLocale();
  const wordsOf = useProblemWords();
  if (askedEnd === undefined) return null;
  const [name, yearName] = [FIELD.entryEnd(id), FIELD.entryEndYear(id)];
  // What Save found wrong goes as soon as the person has mended it.
  const [, wrong] = endCheck(entry, fields);
  const agents = agentsEnd(entry);
  const given = agents && t("import.given.endGiven", { date: monthYear(agents, locale) });
  return (
    <div data-part="end-asked" className="flex flex-col items-start gap-2 py-1">
      <ChoiceGroup
        label={agents === undefined ? t("import.given.endAskEarly") : t("import.given.endAsk")}
        value={fields(name) === "" ? null : fields(name)}
        onChange={(value) => change(name, value)}
        choices={[
          ...(given === undefined ? [] : [{ value: "ended", label: given }]),
          {
            value: "other",
            label:
              given === undefined ? t("import.given.endOtherAlone") : t("import.given.endOther"),
          },
          { value: "now", label: t("import.given.endNow") },
        ]}
      />
      {fields(name) === "other" ? (
        <TextField
          label={t("import.given.endYear")}
          description={t("job.yearHint", { example: year(2022, locale) })}
          defaultValue={fields(yearName)}
          onChange={(value) => change(yearName, value)}
          error={wordsOf(problems[yearName] && wrong)}
        />
      ) : null}
      {problems[name] === undefined || wrong !== "required" ? null : (
        <p role="alert" className="text-small text-danger">
          {t("import.given.endNeeded")}
        </p>
      )}
    </div>
  );
}

interface EntryFieldsProps extends RowFields {
  readonly entry: ReviewEntry;
  /** The entry's name as the row shows it, which each field's label names aloud. */
  readonly name: string;
  readonly problems: ProblemsByField;
  readonly close: () => void;
}

/**
 * The entry's own fields, open in its row. A new job's own lines take the job's title, so they
 * have no name field. The first field takes the focus, as the Edit pressed is gone.
 */
function EntryFields({ entry, name, problems, fields, change, close }: EntryFieldsProps) {
  const { t } = useTranslation();
  const wordsOf = useProblemWords();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, []);
  const detail = t("import.entryFieldOf", { entry: name });
  const field = (id: string) => ({
    detail,
    defaultValue: fields(id),
    onChange: (next: string) => change(id, next),
    error: wordsOf(problems[id]),
  });
  return (
    <div ref={box} className="flex flex-col gap-3 pt-2">
      {entry.type === "role" ? null : (
        <TextField label={t("entry.name")} {...field(FIELD.entryName(entry.id))} />
      )}
      <TextField label={t("entry.text")} multiline {...field(FIELD.entryText(entry.id))} />
      <TextField
        label={t("entry.skills")}
        description={t("entry.skillsHint")}
        {...field(FIELD.entrySkills(entry.id))}
      />
      <div className="flex">
        <Button icon={Check} onClick={close}>
          {t("import.done")}
        </Button>
      </div>
    </div>
  );
}

interface FoundRowProps extends RowFields {
  readonly entry: ReviewEntry;
  /** The name the row shows: the entry's name, or for a new job's own lines, words about them. */
  readonly name: string;
  readonly editing: EntryEditing;
  readonly given?: GivenKind | undefined;
  /** What Save found wrong, by field. */
  readonly problems: ProblemsByField;
}

/** One entry the agent found: ticked to keep it, and open in place to edit it. */
export function FoundRow(props: FoundRowProps) {
  const { entry, name, editing, problems, fields, change, given } = props;
  const { t } = useTranslation();
  const keep = FIELD.keep(entry.id);
  const open = editing.open === entry.id;
  // Done gives the focus back to the row's Edit, where the person pressed it.
  const edit = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) edit.current?.focus();
    wasOpen.current = open;
  }, [open]);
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
          {given ? <EntryDates {...{ entry, fields }} /> : null}
          <EndAsked {...{ entry, problems, fields, change }} />
          {/* Open, the row says where the entry came from first, so Done ends it. */}
          {open ? (
            <>
              <Source files={entry.files} given={given} />
              <EntryFields
                entry={entry}
                name={name}
                problems={problems}
                fields={fields}
                change={change}
                close={() => editing.toggle(undefined)}
              />
            </>
          ) : (
            <>
              <EntryFacts entry={entry} fields={fields} given={given} />
              <Source files={entry.files} given={given} />
            </>
          )}
        </div>
      </div>
      {open ? null : (
        <Button
          ref={edit}
          kind="plain"
          size="small"
          icon={Pencil}
          aria-label={t("profile.editEntry", { entry: name })}
          onClick={() => editing.toggle(entry.id)}
        >
          {t("profile.edit")}
        </Button>
      )}
    </li>
  );
}
