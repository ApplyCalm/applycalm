// The words a mark of the rail shows in its preview and reads aloud.
import type { TFunction } from "i18next";
import type { Language } from "../../shared/settings.ts";
import type { MarkedKind, RailMark } from "./rail.ts";

// The heading of each card the rail marks, as the card itself shows it.
const HEADINGS: Record<Exclude<MarkedKind, "person" | "held">, (t: TFunction) => string> = {
  site: (t) => t("site.question"),
  fit: (t) => t("fit.title"),
  cv: (t) => t("cv.title"),
  question: (t) => t("question.title"),
  ready: (t) => t("status.ready"),
  provider: (t) => t("import.providerTitle"),
  pack: (t) => t("pack.heading"),
  emailDraft: (t) => t("emailDraft.heading"),
};

/** A mark's first line: the person's own words, or the heading of the card that asks them. */
export function titleOf({ item, words }: RailMark, t: TFunction): string {
  if (item.kind === "held") return t("feed.held", { site: item.site });
  if (item.kind !== "person") return HEADINGS[item.kind](t);
  return words === undefined || words.trim() === "" ? t("feed.yourMessage") : words;
}

/**
 * What a mark shows under its first line: the words its card asks about, or else the agent's last
 * words of that turn, as T3 Code shows the reply that ended a turn.
 */
export function bodyOf({ item, words, reply }: RailMark, language: Language): string | undefined {
  if (item.kind !== "person" && words !== undefined) return words;
  return reply?.[language];
}
