// How the page names what a message mentions, and what stands there once the person deleted it.
import type { Mention } from "@applycalm/core/mentions";
import type { TFunction } from "i18next";
import type { ShownFacts } from "../../shared/mentions.ts";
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

type Nothing = Extract<ShownFacts, { readonly gone: true }>;

/** Why the agent gets nothing of a mention, and what the person can do. */
export function whyNothing(t: TFunction, { source, why }: Nothing): string {
  if (why === "renamed") return t("composer.mention.renamed");
  if (why === "private") return t("composer.mention.private");
  if (why === "site") return t("composer.mention.site");
  return source === "application"
    ? t("composer.mention.wasDeleted")
    : t("composer.mention.wasRemoved");
}
