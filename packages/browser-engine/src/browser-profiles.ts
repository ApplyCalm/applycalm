// The browser's profiles, each with its own cookies and sign-ins on the disk (ARCHITECTURE §4.1).
// Imports no Electron, so the settings and the start can use it before any session is made.
import { join } from "node:path";

/** The profile every person has. Its folder is the one the browser had before there were others. */
export const FIRST_PROFILE = "1";

const NAMED = "applycalm-profile-";
const ID = /^(?:1|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/** Whether `id` is the first profile's or one ApplyCalm made, so its folder's name is safe. */
export const isProfileId = (id: string): boolean => ID.test(id);

function named(id: string): string {
  if (!isProfileId(id)) throw new Error("This is no browser profile's id.");
  return `${NAMED}${id}`;
}

/** What Electron calls the session of the profile `id`, which it keeps on the disk. */
export const partitionOf = (id: string): string => `persist:${named(id)}`;

/** The folder that holds the folder of each profile, in the app's data folder `userData`. */
export const profilesIn = (userData: string): string => join(userData, "Partitions");

/** Where Electron keeps what the sites of the profile `id` saved. */
export const profileFolder = (userData: string, id: string): string =>
  join(profilesIn(userData), named(id));

/** The profile whose folder has the name `folder`, or undefined for any other folder. */
export function profileOfFolder(folder: string): string | undefined {
  const id = folder.startsWith(NAMED) ? folder.slice(NAMED.length) : "";
  return isProfileId(id) ? id : undefined;
}
