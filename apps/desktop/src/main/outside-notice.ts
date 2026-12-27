// The desktop notification of a job an agent outside ApplyCalm suggests. It follows the person's
// choice for every other one, and nothing of it takes the focus until they press it.
import type { TFunction } from "i18next";
import type { OutsideJob } from "../shared/outside-agents.ts";
import { aboutWords } from "./notice-words.ts";
import type { Banner } from "./notices.ts";
import { oneBanner, type OneBannerOptions } from "./one-banner.ts";

interface OutsideNoticeOptions extends OneBannerOptions {
  readonly t: TFunction;
  /** Brings the app to the front on the page with the card. */
  readonly open: () => void;
}

/** Tells of the job that waits from now on, once, and takes its notification back as it goes. */
export function outsideNotice({ t, open, ...ways }: OutsideNoticeOptions) {
  let shown: (Banner & { readonly card: number }) | undefined;
  const close = () => {
    shown?.close();
    shown = undefined;
  };
  let told = 0;
  return (job: OutsideJob | undefined): void => {
    if (job?.card !== shown?.card) close();
    if (job === undefined || job.card === told) return;
    told = job.card;
    const words = { title: t("notice.outsideJob"), body: aboutWords(t, job) };
    const press = () => {
      close();
      open();
    };
    const banner = oneBanner(ways, words, press);
    shown = banner && { card: job.card, ...banner };
  };
}
