// What the sidebar says of the looks for jobs, on Find jobs and on each search's folder: one is at
// work, one asks something or stopped early, or how many jobs or pages one found or how many jobs it
// compared, until the person opens its list.
import type { NavigationItem } from "@applycalm/ui";
import type { TFunction } from "i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import { count, type Locale } from "../format.ts";
import { looksNow, lookUnseen } from "./visits.ts";

type Searches = readonly Pick<SavedSearch, "id" | "look">[];
type Visits = Parameters<typeof lookUnseen>[0];

interface LookSign {
  readonly sign: NonNullable<NavigationItem["sign"]>;
  /** The one search it is about, if it is one. */
  readonly search: string | undefined;
}

/** The ends the sidebar tells of, the one that needs the person most first. */
const TOLD = ["asks", "cut", "found", "compared", "pages"] as const;

/** The sign of `searches`: one at work first, then what the person has not seen yet. */
export function lookSign(
  t: TFunction,
  locale: Locale,
  searches: Searches,
  visits: Visits,
): LookSign | undefined {
  const works = searches.find(({ look }) => look !== null && looksNow(look));
  if (works !== undefined)
    return { sign: { kind: "works", words: t("findJobs.atWork") }, search: works.id };
  const unseen = searches.filter((one) => lookUnseen(visits, one));
  const told = TOLD.find((end) => unseen.some(({ look }) => look?.now === end));
  if (told === undefined) return undefined;
  const ended = unseen.filter(({ look }) => look?.now === told);
  const search = ended.length === 1 ? ended[0]?.id : undefined;
  if (told === "asks" || told === "cut") {
    const words = told === "asks" ? t("notice.look.asks") : t("notice.look.cut");
    return { sign: { kind: "warning", words }, search };
  }
  const about = ended.reduce((sum, { look }) => sum + (look?.about ?? 0), 0);
  const n = count(about, locale);
  const words = {
    found: t("notice.look.found", { count: about, n }),
    compared: t("notice.look.compared", { count: about, n }),
    pages: t("notice.look.pages", { count: about, n }),
  };
  // Of several lists, each says it on its own folder.
  const early = ended.length === 1 && ended[0]?.look?.early === true;
  const what = early ? t("notice.look.early", { what: words[told] }) : words[told];
  return { sign: { kind: "count", count: n, words: what }, search };
}

/** What the list of a search holds, in place of its applications, or undefined before a page was read. */
export function listLine(
  t: TFunction,
  locale: Locale,
  look: SavedSearch["look"],
): string | undefined {
  if (look === null || look.lookedAt === null) return undefined;
  const { now, jobs, about } = look;
  if (looksNow(look)) return t("findJobs.atWork");
  if (now === "asks") return t("notice.look.asks");
  if (now === "pages") return t("findPages.toLookAt", { count: about, n: count(about, locale) });
  if (jobs > 0) return t("notice.look.found", { count: jobs, n: count(jobs, locale) });
  if (now === "noPages") return t("notice.look.noPages");
  return now === "cut" ? t("notice.look.cut") : t("notice.look.none");
}
