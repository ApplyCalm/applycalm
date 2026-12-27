// The desktop notification of a look for jobs that ended, or that waits for the person's yes, while
// they are elsewhere (ARCHITECTURE §6.6).
import { ASKS, lookOf } from "@applycalm/core/job-looks";
import { Effect } from "effect";
import type { TFunction } from "i18next";
import type { LookNow } from "../shared/searches.ts";
import type { Settings } from "../shared/settings.ts";
import { endedEarly, nowOf } from "./find-view.ts";
import type { Banner } from "./notices.ts";
import { oneBanner, type OneBannerOptions } from "./one-banner.ts";

/** An end the person hears of. */
export type LookNews = Exclude<LookNow, "searching" | "reading" | "comparing" | "ended">;

/** Whether `now` is an end the person hears of, and no work or an end with nothing to tell. */
const isEnd = (now: LookNow): now is LookNews =>
  now !== "searching" && now !== "reading" && now !== "comparing" && now !== "ended";

export interface LookTold {
  readonly search: number;
  /** The name of the search. */
  readonly name: string;
  readonly news: LookNews;
  /** How many jobs it found or compared. */
  readonly jobs: number;
  /** How many new pages a web search listed. */
  readonly pages: number;
  /** Whether the reading of its list stopped before the end. */
  readonly early: boolean;
}

/** What the person hears of a look that ended, and nothing of one they stopped. */
export const newsOf = (search: number) =>
  Effect.map(lookOf(search), (look): LookTold | undefined => {
    const { name, stage, problem, found, compared } = look;
    const now = nowOf(look);
    if (!isEnd(now)) return undefined;
    if (stage === "stopped" && problem !== ASKS) return undefined;
    const early = endedEarly(look);
    return { search, name, news: now, jobs: compared ?? found, pages: found, early };
  });

function titleOf(
  t: TFunction,
  { news, jobs, pages, early }: LookTold,
  { language, digits }: Settings,
): string {
  const numbers = new Intl.NumberFormat(`${language}-u-nu-${digits ?? "latn"}`);
  const titles: Record<LookNews, string> = {
    found: t("notice.look.found", { count: jobs, n: numbers.format(jobs) }),
    compared: t("notice.look.compared", { count: jobs, n: numbers.format(jobs) }),
    none: t("notice.look.none"),
    pages: t("notice.look.pages", { count: pages, n: numbers.format(pages) }),
    noPages: t("notice.look.noPages"),
    asks: t("notice.look.asks"),
    cut: t("notice.look.cut"),
  };
  return early ? t("notice.look.early", { what: titles[news] }) : titles[news];
}

interface LookNoticeOptions extends OneBannerOptions {
  readonly t: TFunction;
  readonly settings: () => Settings;
  /** Brings the app to the front on the list of `search`. */
  readonly open: (search: number) => void;
}

/** Tells how a look ended. The next one takes its place, as one look runs at a time. */
export function lookNotice({ t, settings, open, ...ways }: LookNoticeOptions) {
  let shown: Banner | undefined;
  const close = () => {
    shown?.close();
    shown = undefined;
  };
  return (told: LookTold): void => {
    close();
    const words = { title: titleOf(t, told, settings()), body: told.name };
    shown = oneBanner(ways, words, () => {
      close();
      open(told.search);
    });
  };
}
