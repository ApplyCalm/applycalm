import type { Preferences } from "@applycalm/core/preferences";
import type { ReactNode } from "react";
import type {
  CertificationInput,
  ContactInput,
  EntryInput,
  JobInput,
  JobWorkInput,
  StudyInput,
} from "@applycalm/core/profile-inputs";
import type { Marked } from "../../shared/profile.ts";
import type { SettingsState } from "../use-settings.ts";
import { CertificationForm } from "./CertificationForm.tsx";
import { ContactForm } from "./ContactForm.tsx";
import { EntryForm } from "./EntryForm.tsx";
import { JobForm } from "./JobForm.tsx";
import { PreferencesForm } from "./PreferencesForm.tsx";
import { Profile } from "./Profile.tsx";
import type { Removing } from "./Removal.tsx";
import type { FormOf, ShownProfile } from "./says.ts";
import { StudyForm } from "./StudyForm.tsx";
import type { Opened } from "./use-row-form.tsx";
import type { Save } from "./use-submit.tsx";
import { WorkForm } from "./WorkForm.tsx";

/** How each form saves, and how a row is removed. A preview page saves nothing. */
export interface ProfileSaves {
  readonly contact: Save<Marked<ContactInput>>;
  readonly preferences: Save<Marked<Preferences>>;
  readonly job: Save<Marked<JobInput>>;
  readonly entry: Save<Marked<EntryInput>>;
  readonly work: Save<Marked<JobWorkInput>>;
  readonly study: Save<Marked<StudyInput>>;
  readonly certification: Save<Marked<CertificationInput>>;
  readonly remove: ((input: Marked<{ readonly id: string }>) => Promise<void>) | undefined;
}

export const NO_SAVES: ProfileSaves = {
  contact: undefined,
  preferences: undefined,
  job: undefined,
  entry: undefined,
  work: undefined,
  study: undefined,
  certification: undefined,
  remove: undefined,
};

interface ProfilePagesProps {
  readonly route: string;
  /** The address after "profile/", split at each "/": a form, a job's new entry or own work, or a row. */
  readonly path: readonly string[];
  readonly state: SettingsState;
  readonly profile: ShownProfile;
  readonly saves: ProfileSaves;
  /** What a refused save found, with the ways on from there. A preview page has none. */
  readonly elsewhere?: Pick<Opened, "there" | "onTake" | "onLeave">;
}

const NOWHERE = { onTake: () => undefined, onLeave: () => undefined };

/** What row `id` of `profile` is called, or undefined when it is not there. */
function calledOf(id: string, profile: ShownProfile): Removing["called"] | undefined {
  const job = profile.jobs.find((one) => one.id === id);
  if (job !== undefined) return { name: job.role, company: job.company };
  const rows = [
    ...profile.jobs.flatMap(({ entries }) => entries),
    ...profile.others,
    ...profile.studies.map((study) => ({ id: study.id, name: study.what })),
    ...profile.certifications,
  ];
  const row = rows.find((one) => one.id === id);
  return row && { name: row.name, company: "" };
}

/** What the form of row `id` needs to remove it: all that goes with it now, and the mark of that. A row
 * that is gone can't be removed. */
function removingOf(
  id: string,
  { path, profile, saves, elsewhere }: ProfilePagesProps,
): Removing | undefined {
  const latest = elsewhere?.there?.profile ?? profile;
  const called = calledOf(id, latest);
  if (called === undefined) return undefined;
  const { remove } = saves;
  const mark = latest.marks?.rows[id]?.removal;
  return {
    called,
    remove: remove && (() => remove({ id, ...(mark === undefined ? {} : { mark }) })),
    cvs: latest.cvs,
    entries: latest.jobs.find((job) => job.id === id)?.entries ?? [],
    asked: path[1] === "remove",
  };
}

/** The form of the row of the profile with this id, or undefined when the profile has none. */
function rowForm(id: string, props: ProfilePagesProps): ReactNode {
  const { route, state, profile, saves, elsewhere = NOWHERE } = props;
  const opened = { of: { kind: "row", id } as const, profile, ...elsewhere };
  const removing = removingOf(id, props);
  const shared = { route, state, opened, ...(removing === undefined ? {} : { removing }) };
  const keepOutAsked = props.path[1] === "keep-out";
  const job = profile.jobs.find((candidate) => candidate.id === id);
  if (job !== undefined) return <JobForm {...shared} job={job} save={saves.job} />;
  for (const owner of profile.jobs) {
    const entry = owner.entries.find((candidate) => candidate.id === id);
    if (entry !== undefined)
      return (
        <EntryForm
          {...shared}
          owner={{ job: owner }}
          entry={entry}
          save={saves.entry}
          keepOutAsked={keepOutAsked}
        />
      );
  }
  const other = profile.others.find((candidate) => candidate.id === id);
  if (other !== undefined)
    return (
      <EntryForm
        {...shared}
        owner={{ company: other.company }}
        entry={other}
        save={saves.entry}
        keepOutAsked={keepOutAsked}
      />
    );
  const study = profile.studies.find((candidate) => candidate.id === id);
  if (study !== undefined) return <StudyForm {...shared} study={study} save={saves.study} />;
  const found = profile.certifications.find((candidate) => candidate.id === id);
  if (found !== undefined)
    return <CertificationForm {...shared} certification={found} save={saves.certification} />;
  return undefined;
}

/** The form of a part of the profile, of something new or of a job's own work. */
function partForm(props: ProfilePagesProps): ReactNode {
  const { route, path, state, profile, saves, elsewhere = NOWHERE } = props;
  const [id = "", more] = path;
  const form = (of: FormOf) => ({ route, state, opened: { of, profile, ...elsewhere } });
  if (id === "contact")
    return (
      <ContactForm {...form({ kind: "contact" })} contact={profile.contact} save={saves.contact} />
    );
  if (id === "preferences")
    return (
      <PreferencesForm
        {...form({ kind: "preferences" })}
        preferences={profile.preferences}
        save={saves.preferences}
      />
    );
  if (id === "new-job") return <JobForm {...form({ kind: "new" })} save={saves.job} />;
  if (id === "new-study") return <StudyForm {...form({ kind: "new" })} save={saves.study} />;
  if (id === "new-certification")
    return <CertificationForm {...form({ kind: "new" })} save={saves.certification} />;
  const job = profile.jobs.find((candidate) => candidate.id === id);
  if (job !== undefined && more === "new")
    return (
      <EntryForm
        {...form({ kind: "newEntry", job: id })}
        owner={{ job }}
        entry={undefined}
        save={saves.entry}
      />
    );
  if (job !== undefined && more === "work")
    return <WorkForm {...form({ kind: "work", id })} job={job} save={saves.work} />;
  return undefined;
}

/** My profile, or one of its forms, by the address. */
export function ProfilePages(props: ProfilePagesProps) {
  const { route, path, state, profile } = props;
  const [id] = path;
  const form = partForm(props) ?? (id === undefined ? undefined : rowForm(id, props));
  return form ?? <Profile route={route} state={state} profile={profile} />;
}
