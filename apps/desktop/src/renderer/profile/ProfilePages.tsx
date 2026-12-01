import type {
  ContactInput,
  EntryInput,
  JobInput,
  Profile as ProfileData,
} from "../../shared/profile.ts";
import type { SettingsState } from "../use-settings.ts";
import { ContactForm } from "./ContactForm.tsx";
import { EntryForm } from "./EntryForm.tsx";
import { JobForm } from "./JobForm.tsx";
import { Profile } from "./Profile.tsx";
import type { Save } from "./use-submit.tsx";

/** How each form saves. A preview page saves nothing. */
export interface ProfileSaves {
  readonly contact: Save<ContactInput>;
  readonly job: Save<JobInput>;
  readonly entry: Save<EntryInput>;
}

export const NO_SAVES: ProfileSaves = { contact: undefined, job: undefined, entry: undefined };

interface ProfilePagesProps {
  readonly route: string;
  /** The address after "profile/", split at each "/": a form, a job's new entry, or an entry. */
  readonly path: readonly string[];
  readonly state: SettingsState;
  readonly profile: ProfileData;
  readonly saves: ProfileSaves;
}

/** My profile, or one of its forms, by the address. */
export function ProfilePages({ route, path, state, profile, saves }: ProfilePagesProps) {
  const [id, more] = path;
  if (id === "contact")
    return (
      <ContactForm route={route} contact={profile.contact} state={state} save={saves.contact} />
    );
  if (id === "new-job") return <JobForm route={route} state={state} save={saves.job} />;
  const job = profile.jobs.find((candidate) => candidate.id === id);
  if (job !== undefined && more === "new")
    return <EntryForm route={route} job={job} entry={undefined} state={state} save={saves.entry} />;
  for (const owner of profile.jobs) {
    const entry = owner.entries.find((candidate) => candidate.id === id);
    if (entry !== undefined)
      return <EntryForm route={route} job={owner} entry={entry} state={state} save={saves.entry} />;
  }
  return <Profile route={route} state={state} profile={profile} />;
}
