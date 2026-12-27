// The desktop notification of a look for jobs that ended, or that waits for the person's yes, while
// they are elsewhere (ARCHITECTURE §6.6).
import type { TFunction } from "i18next";
import type { Settings } from "../shared/settings.ts";
import type { Banner } from "./notices.ts";
import { oneBanner, type OneBannerOptions } from "./one-banner.ts";

/** How a look ended: with jobs, with none new, at a question, or cut short. */
export type LookNews = "found" | "none" | "asks" | "cut";

export interface LookTold {
  readonly search: number;
  /** The name of the search. */
  readonly name: string;
  readonly news: LookNews;
  /** How many jobs its list holds. */
  readonly jobs: number;
}

function titleOf(t: TFunction, { news, jobs }: LookTold, { language, digits }: Settings): string {
  const n = new Intl.NumberFormat(`${language}-u-nu-${digits ?? "latn"}`).format(jobs);
  const titles: Record<LookNews, string> = {
    found: t("notice.look.found", { count: jobs, n }),
    none: t("notice.look.none"),
    asks: t("notice.look.asks"),
    cut: t("notice.look.cut"),
  };
  return titles[news];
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
