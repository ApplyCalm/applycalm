// The words a mark of the rail shows in its preview and reads aloud.
import type { TFunction } from "i18next";
import type { Language } from "../../shared/settings.ts";
import type { Locale } from "../format.ts";
import { type FeedItem, wordsIn } from "../preview/model.ts";
import { approvalWords } from "./approval-words.ts";
import type { MarkedKind, RailMark } from "./rail.ts";
import { siteWords } from "./words.ts";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { readonly kind: K }>;
type Headed = Exclude<MarkedKind, "person" | "held" | "site" | "approval">;

// The heading of each card the rail marks, as the card itself shows it.
const HEADINGS: Record<Headed, (t: TFunction) => string> = {
  fit: (t) => t("fit.title"),
  cv: (t) => t("cv.title"),
  question: (t) => t("question.title"),
  ready: (t) => t("status.ready"),
  provider: (t) => t("run.providerTitle"),
  pack: (t) => t("pack.heading"),
  emailDraft: (t) => t("emailDraft.heading"),
};

// T3 Code's bound on a mark's words. A screen reader reads them whole, and a message runs to 4,000.
const MOST = 1500;

function cut(words: string): string {
  if (words.length <= MOST) return words;
  const last = words.charCodeAt(MOST - 1);
  // Not between the two halves of a character written as a pair.
  return words.slice(0, last >= 0xd800 && last <= 0xdbff ? MOST - 1 : MOST);
}

/** The site card's question, or the line the feed shows once it is answered or its posting closed. */
function siteTitle(item: Item<"site">, t: TFunction): string {
  const words = siteWords(t, item);
  if (item.answer === undefined) return item.closed ? t("site.closed") : words.question;
  return item.answer === "yes" ? words.confirmed : words.refused;
}

/** What became of a held form, read in the order its line in the feed reads it. */
function heldTitle(item: Item<"held">, t: TFunction): string {
  if (item.sent !== undefined) return t("feed.heldSent", { site: item.site });
  if (item.notSent !== undefined) return t("feed.heldNotSent", { site: item.site });
  if (item.noAnswer !== undefined) return t("feed.heldNoAnswer", { site: item.site });
  return t("feed.held", { site: item.site });
}

/**
 * A mark's first line: the person's own words, or what its entry says in the feed, which is a
 * card's heading while it asks and the line it becomes once it is settled.
 */
export function titleOf({ item, words }: RailMark, t: TFunction, locale: Locale): string {
  if (item.kind === "held") return heldTitle(item, t);
  if (item.kind === "site") return siteTitle(item, t);
  if (item.kind === "approval") return approvalWords(t, item, locale);
  if (item.kind !== "person") return HEADINGS[item.kind](t);
  return words === undefined || words.trim() === "" ? t("feed.yourMessage") : cut(words);
}

/**
 * What a mark shows under its first line: the words its card asks about, or else the agent's last
 * words of that turn, as T3 Code shows the reply that ended a turn.
 */
export function bodyOf({ item, words, reply }: RailMark, language: Language): string | undefined {
  const body =
    item.kind !== "person" && words !== undefined ? words : reply && wordsIn(reply, language);
  return body === undefined ? undefined : cut(body);
}
