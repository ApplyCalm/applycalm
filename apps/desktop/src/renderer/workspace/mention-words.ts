// How the page names what a message mentions, and what stands there once the person deleted it.
import type { Mention } from "@applycalm/core/mentions";
import type { TFunction } from "i18next";
import { isolated } from "../format.ts";

/** The role or the entry's title. */
export function titleOf(t: TFunction, { kind, title, deleted }: Mention): string {
  if (!deleted) return title;
  return kind === "application"
    ? t("composer.mention.deletedApplication")
    : t("composer.mention.deletedEntry");
}

/** Its title and its company in a line of the app's own words. */
export function nameIn(t: TFunction, mention: Mention): string {
  const title = isolated(titleOf(t, mention));
  return mention.org === "" ? title : `${title} · ${isolated(mention.org)}`;
}
