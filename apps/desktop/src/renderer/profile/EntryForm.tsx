import { useTranslation } from "react-i18next";
import { useLanguage } from "../i18n.ts";
import type { Entry, EntryInput, Job } from "../../shared/profile.ts";
import { CheckboxField, Dot, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { type EntryPlace, type Fields, readEntry } from "./form-values.ts";
import { FormPage } from "./FormPage.tsx";
import { KeepOut, useKeepOut } from "./KeepOut.tsx";
import { someYears } from "./parts.tsx";
import { Removal, type Removing } from "./Removal.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

/** Where an entry is: under a job, or, for one an import saved, at a company with no job. */
export type EntryOwner = { readonly job: Job } | { readonly company: string };

interface EntryFormProps {
  readonly route: string;
  readonly owner: EntryOwner;
  /** The entry to edit, or undefined for a new entry of the job. */
  readonly entry: Entry | undefined;
  readonly state: SettingsState;
  readonly save: Save<EntryInput>;
  readonly removing?: Removing;
  /** The address asks for the dialog that keeps the entry out of CVs, as a preview page draws it. */
  readonly keepOutAsked?: boolean;
}

/** The job or the company above the entry's fields. */
export function OwnerLine({ owner }: { readonly owner: EntryOwner }) {
  const { t } = useTranslation();
  const language = useLanguage();
  if ("company" in owner)
    return (
      <p className="text-small text-ink-muted">
        <bdi>{owner.company}</bdi>
      </p>
    );
  const { job } = owner;
  const shown = someYears(t, language, job.from, job.to);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
      <bdi>{job.company}</bdi>
      <Dot />
      <bdi>{job.role}</bdi>
      {shown === undefined ? null : (
        <>
          <Dot />
          {shown}
        </>
      )}
    </p>
  );
}

function placeOf(owner: EntryOwner, entry: Entry | undefined): EntryPlace {
  if ("job" in owner) return { jobId: owner.job.id, entryId: entry?.id ?? null };
  if (entry === undefined) throw new Error("An entry under no job can be edited, not added.");
  return { jobId: null, entryId: entry.id };
}

/** The entry as its form would save it once kept out of CVs, which the address asks about. */
function keptOut(place: EntryPlace, entry: Entry | undefined): EntryInput | undefined {
  if (entry === undefined) return undefined;
  return { ...place, name: entry.name, text: entry.text, skills: entry.skills, useInCvs: false };
}

/** One entry of the profile, open to edit, or a new one under its job. */
export function EntryForm(props: EntryFormProps) {
  const { route, owner, entry, state, save, removing, keepOutAsked = false } = props;
  const { t } = useTranslation();
  const place = placeOf(owner, entry);
  const keeping = useKeepOut(keepOutAsked ? keptOut(place, entry) : undefined, removing?.cvs ?? []);
  const read = (get: Fields) => readEntry(get, place);
  const { problems, failed, onSubmit, send } = useSubmit(read, save, keeping.ask);
  const problem = useProblemText();
  const remove =
    entry === undefined || removing === undefined ? null : (
      <Removal
        removing={removing}
        id={entry.id}
        label={t("entry.remove")}
        title={t("remove.title", { name: entry.name })}
      />
    );
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={entry === undefined ? t("entry.new") : t("entry.edit")}
      onSubmit={onSubmit}
    >
      <OwnerLine owner={owner} />
      <TextField
        name="name"
        label={t("entry.name")}
        defaultValue={entry?.name ?? ""}
        error={problem(problems.name)}
      />
      <TextField
        name="text"
        label={t("entry.text")}
        defaultValue={entry?.text ?? ""}
        description={t("entry.textHint")}
        error={problem(problems.text)}
        multiline
      />
      <TextField
        name="skills"
        label={t("entry.skills")}
        // The person edits this text, so it takes the commas its hint asks for in every
        // language. Arabic's list form joins with "و", which reads as part of a skill.
        defaultValue={entry?.skills.join(", ") ?? ""}
        description={t("entry.skillsHint")}
      />
      <CheckboxField
        name="use"
        label={t("entry.useInCvs")}
        defaultChecked={keepOutAsked ? false : (entry?.useInCvs ?? true)}
      />
      <KeepOut keeping={keeping} send={send} />
      <SaveRow label={t("entry.save")} failed={failed} remove={remove} />
    </FormPage>
  );
}
