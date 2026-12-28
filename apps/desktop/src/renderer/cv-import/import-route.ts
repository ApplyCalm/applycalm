// The import's addresses: its own, and one that names the application or the search a CV is for.
import type { Saved } from "../../shared/import-review.ts";
import type { ImportFor } from "../../shared/import-state.ts";
import { BUILD_ROUTE } from "../cv-build/build-route.ts";
import { FIND_ROUTE, lookHash } from "../find/find-route.ts";

/** The import opened from the page at `address`, which leads back to its application once saved. */
export function importFrom(address: string): string {
  const id = /^#workspace\/(\d{1,9})$/.exec(address)?.[1];
  return id === undefined ? "cv/import" : `cv/import/${id}`;
}

const idOf = (digits: string | undefined) => Number(digits ?? 0) || null;

/** The application or the search the import at `route` is for, or null when opened for itself. */
export function waitingIn(route: string): ImportFor {
  if (route === "cv/import/build") return { build: true };
  const [found, find, id] = /^cv\/import(\/find)?(?:\/(\d{1,9}))?$/.exec(route) ?? [];
  if (found === undefined) return null;
  return find === undefined ? idOf(id) : { find: idOf(id) };
}

/** Where a Save leads: back to what the CV was for, to the first new CV, or My profile. */
export function savedTo(saved: Pick<Saved, "cvs" | "application" | "find" | "build">): string {
  if (saved.build) return `#${BUILD_ROUTE}`;
  if (saved.application !== undefined) return `#workspace/${saved.application}`;
  if (saved.find !== undefined)
    return saved.find === null ? `#${FIND_ROUTE}` : lookHash(String(saved.find));
  const [first] = saved.cvs;
  return first === undefined ? "#profile" : `#cv/${first}/added`;
}
