// What a browser profile keeps on the computer (ARCHITECTURE §4.1): the sites with a sign-in or
// another cookie there, and the delete of all of it.
import { sessionOf } from "@applycalm/browser-engine/tab";
import { sitesOf } from "./profile-sites.ts";

/** The sites the profile `id` keeps cookies of, by name. */
export async function sitesIn(id: string): Promise<string[]> {
  const cookies = await sessionOf(id).cookies.get({});
  return sitesOf(cookies.flatMap(({ domain }) => domain ?? []));
}

/** Deletes all that the sites left in the profile `id`, whose tabs are closed. */
export async function eraseProfile(id: string): Promise<void> {
  const own = sessionOf(id);
  await own.closeAllConnections();
  await Promise.all([own.clearData(), own.clearCache(), own.clearAuthCache()]);
  await own.cookies.flushStore();
}
