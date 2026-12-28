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
import type { Profile as ProfileData } from "../../shared/profile.ts";
import type { SettingsState } from "../use-settings.ts";
import { CertificationForm } from "./CertificationForm.tsx";
import { ContactForm } from "./ContactForm.tsx";
import { EntryForm } from "./EntryForm.tsx";
import { JobForm } from "./JobForm.tsx";
import { PreferencesForm } from "./PreferencesForm.tsx";
import { Profile } from "./Profile.tsx";
import type { Remove, Removing } from "./Removal.tsx";
import { StudyForm } from "./StudyForm.tsx";
import type { Save } from "./use-submit.tsx";
import { WorkForm } from "./WorkForm.tsx";

/** How each form saves, and how a row is removed. A preview page saves nothing. */
export interface ProfileSaves {
  readonly contact: Save<ContactInput>;
  readonly preferences: Save<Preferences>;
  readonly job: Save<JobInput>;
  readonly entry: Save<EntryInput>;
  readonly work: Save<JobWorkInput>;
  readonly study: Save<StudyInput>;
  readonly certification: Save<CertificationInput>;
  readonly remove: Remove;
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
  readonly profile: ProfileData;
  readonly saves: ProfileSaves;
}

/** The form of the row of the profile with this id, or undefined when the profile has none. */
function rowForm(id: string, props: ProfilePagesProps, removing: Removing): ReactNode {
  const { route, state, profile, saves } = props;
  const shared = { route, state, removing };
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

/** My profile, or one of its forms, by the address. */
export function ProfilePages(props: ProfilePagesProps) {
  const { route, path, state, profile, saves } = props;
  const [id, more] = path;
  if (id === "contact")
    return (
      <ContactForm route={route} contact={profile.contact} state={state} save={saves.contact} />
    );
  if (id === "preferences")
    return (
      <PreferencesForm
        route={route}
        preferences={profile.preferences}
        state={state}
        save={saves.preferences}
      />
    );
  if (id === "new-job") return <JobForm route={route} state={state} save={saves.job} />;
  if (id === "new-study") return <StudyForm route={route} state={state} save={saves.study} />;
  if (id === "new-certification")
    return <CertificationForm route={route} state={state} save={saves.certification} />;
  const job = profile.jobs.find((candidate) => candidate.id === id);
  if (job !== undefined && more === "new")
    return (
      <EntryForm route={route} owner={{ job }} entry={undefined} state={state} save={saves.entry} />
    );
  if (job !== undefined && more === "work")
    return <WorkForm route={route} job={job} state={state} save={saves.work} />;
  const removing = { remove: saves.remove, cvs: profile.cvs, asked: more === "remove" };
  const form = id === undefined ? undefined : rowForm(id, props, removing);
  return form ?? <Profile route={route} state={state} profile={profile} />;
}
