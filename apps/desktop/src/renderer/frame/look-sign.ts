// What the sidebar says of the looks for jobs, on Find jobs and on each search's folder: one is at
// work, how many jobs one found, or that it stopped early, until the person opens its list.
import type { NavigationItem } from "@applycalm/ui";
import type { TFunction } from "i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import { count, type Locale } from "../format.ts";
import { lookUnseen } from "./visits.ts";

type Searches = readonly Pick<SavedSearch, "id" | "look">[];
type Visits = Parameters<typeof lookUnseen>[0];

interface LookSign {
  readonly sign: NonNullable<NavigationItem["sign"]>;
  /** The one search it is about, if it is one. */
  readonly search: string | undefined;
}

/** The sign of `searches`: one at work first, then what the person has not seen yet. */
export function lookSign(
  t: TFunction,
  locale: Locale,
  searches: Searches,
  visits: Visits,
): LookSign | undefined {
  const works = searches.find(({ look }) => look?.works === true);
  if (works !== undefined)
    return { sign: { kind: "works", words: t("findJobs.atWork") }, search: works.id };
  const ended = searches.filter((one) => lookUnseen(visits, one));
  const [first] = ended;
  if (first === undefined) return undefined;
  const search = ended.length === 1 ? first.id : undefined;
  if (ended.some(({ look }) => look?.cut === true))
    return { sign: { kind: "warning", words: t("notice.look.cut") }, search };
  const jobs = ended.reduce((sum, { look }) => sum + (look?.jobs ?? 0), 0);
  const n = count(jobs, locale);
  const words = t("notice.look.found", { count: jobs, n });
  return { sign: { kind: "count", count: n, words }, search };
}
