// What each change of the browser's profiles makes of the settings (ARCHITECTURE §4.1).
import { randomUUID } from "node:crypto";
import { FIRST_PROFILE } from "@applycalm/browser-engine/profile-id";
import {
  defaultProfile,
  type KeptProfiles,
  MOST_PROFILES,
  PROFILE_NAME_MAX,
  profilesOf,
} from "../shared/browser-profiles.ts";

interface Named {
  readonly id: string;
  readonly name: string;
}

const known = (settings: KeptProfiles, id: string) =>
  profilesOf(settings).some((profile) => profile.id === id);

function mustKnow(settings: KeptProfiles, id: string): void {
  if (!known(settings, id)) throw new Error("There is no such browser profile.");
}

/** Refuses a name another profile has, as the person could not tell the two apart. */
function mustBeFree(settings: KeptProfiles, name: string, id?: string): void {
  if (profilesOf(settings).some((one) => one.id !== id && one.name === name))
    throw new Error("Another browser profile has this name.");
}

/** `settings` with a new profile called `name`. */
export function withProfile<S extends KeptProfiles>(
  settings: S,
  name: string,
  id: string = randomUUID(),
) {
  mustBeFree(settings, name);
  if (profilesOf(settings).length > MOST_PROFILES)
    throw new Error("There are as many browser profiles as ApplyCalm keeps.");
  const browserProfiles = [...(settings.browserProfiles ?? []), { id, name }];
  return { ...settings, browserProfiles };
}

/** `settings` with the profile `id` called `name`. */
export function withName<S extends KeptProfiles>(settings: S, { id, name }: Named) {
  mustKnow(settings, id);
  mustBeFree(settings, name, id);
  const others = settings.browserProfiles ?? [];
  const browserProfiles = others.some((one) => one.id === id)
    ? others.map((one) => (one.id === id ? { id, name } : one))
    : [{ id, name }, ...others];
  return { ...settings, browserProfiles };
}

/** `settings` with `id` as the profile new applications open in. */
export function withDefault<S extends KeptProfiles>(settings: S, id: string): S {
  mustKnow(settings, id);
  return defaultProfile(settings) === id ? settings : { ...settings, browserProfile: id };
}

/** `settings` without the profile `id`, whose folder the next start makes sure is gone. */
export function withoutProfile<S extends KeptProfiles>(settings: S, id: string) {
  mustKnow(settings, id);
  if (id === FIRST_PROFILE) throw new Error("The first browser profile stays.");
  const browserProfiles = (settings.browserProfiles ?? []).filter((one) => one.id !== id);
  const browserProfile = settings.browserProfile === id ? FIRST_PROFILE : settings.browserProfile;
  const goneBrowserProfiles = [...(settings.goneBrowserProfiles ?? []), id];
  return {
    ...settings,
    browserProfiles,
    ...(browserProfile === undefined ? {} : { browserProfile }),
    goneBrowserProfiles,
  };
}

/** `settings` once the folders of `gone` are off the disk. */
export function withoutGone<S extends KeptProfiles>(settings: S, gone: readonly string[]): S {
  const { goneBrowserProfiles = [] } = settings;
  const left = goneBrowserProfiles.filter((id) => !gone.includes(id));
  return left.length === goneBrowserProfiles.length
    ? settings
    : { ...settings, goneBrowserProfiles: left };
}

/** `name`, or with the first number that makes it no other profile's. */
function freeName(settings: KeptProfiles, name: string): string {
  const taken = new Set(profilesOf(settings).map((one) => one.name));
  const numbered = (at: number) => {
    const end = at === 1 ? "" : ` ${at}`;
    return `${name.slice(0, PROFILE_NAME_MAX - end.length)}${end}`;
  };
  let at = 1;
  while (taken.has(numbered(at))) at += 1;
  return numbered(at);
}

/**
 * `settings` with each of `folders` that they do not name, called `name`. Settings a build could
 * not read, or an older build wrote, lose the profiles whose sign-ins are still on the disk.
 */
export function withFound<S extends KeptProfiles>(
  settings: S,
  folders: readonly string[],
  name: string,
): S {
  const gone = settings.goneBrowserProfiles ?? [];
  const lost = folders.filter((id) => !known(settings, id) && !gone.includes(id));
  const room = MOST_PROFILES + 1 - profilesOf(settings).length;
  return lost
    .slice(0, room)
    .reduce<S>((kept, id) => withProfile(kept, freeName(kept, name), id), settings);
}
