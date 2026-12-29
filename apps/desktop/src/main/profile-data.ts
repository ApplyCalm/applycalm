// What a browser profile keeps on the computer (ARCHITECTURE §4.1): the sites with a sign-in or
// another cookie there, and the delete of all of it.
import { sessionOf } from "@applycalm/browser-engine/tab";
import { sitesOf } from "./profile-sites.ts";

/** The sites the profile `id` keeps cookies of, by name. */
export async function sitesIn(id: string): Promise<string[]> {
  const cookies = await sessionOf(id).cookies.get({});
  return sitesOf(cookies.flatMap(({ domain }) => domain ?? []));
}

/**
 * Deletes all that the sites left in the profile `id`, whose pages are closed. It fails before it
 * deletes anything once `over` aborts.
 */
export async function eraseProfile(id: string, over?: AbortSignal): Promise<void> {
  const own = sessionOf(id);
  await own.closeAllConnections();
  over?.throwIfAborted();
  await Promise.all([own.clearData(), own.clearCache(), own.clearAuthCache()]);
  await own.cookies.flushStore();
}
