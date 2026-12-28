// The addresses of a CV built with the agent: its own, and one that names what the CV is for.
import type { BuildFor } from "../../shared/cv-build.ts";
import { FIND_ROUTE, lookHash } from "../find/find-route.ts";

export const BUILD_ROUTE = "cv/build";

/** Whether `route` is the page that builds a CV. */
export const isBuild = (route: string): boolean =>
  route === BUILD_ROUTE || route.startsWith(`${BUILD_ROUTE}/`);

/** The page opened from the one at `address`, which leads back to its application at the end. */
export function buildFrom(address: string): string {
  const id = /^#workspace\/(\d{1,9})$/.exec(address)?.[1];
  if (id !== undefined) return `${BUILD_ROUTE}/${id}`;
  return address.startsWith("#setup") ? `${BUILD_ROUTE}/setup` : BUILD_ROUTE;
}

/** What the CV built at `route` is for, or null when it is for itself. */
export function builtFor(route: string): BuildFor {
  const what = route.slice(BUILD_ROUTE.length + 1);
  if (what === "setup") return "setup";
  const [, find, id] = /^(find)?\/?(\d{1,9})?$/.exec(what) ?? [];
  const number = Number(id ?? 0) || null;
  return find === undefined ? number : { find: number };
}

/** The page of what the CV was for, or undefined when it was for itself. */
export function backTo(from: BuildFor): string | undefined {
  if (from === null) return undefined;
  if (from === "setup") return "setup/preferences";
  if (typeof from === "number") return `workspace/${from}`;
  return from.find === null ? FIND_ROUTE : lookHash(String(from.find)).slice(1);
}
