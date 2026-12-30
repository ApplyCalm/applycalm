// The words of what the agent scheduled for later, on its line and for a screen reader.
import type { TFunction } from "i18next";
import { daysLong, type Locale } from "../format.ts";
import type { FollowTipItem, FollowUpPlanItem } from "./agent-items.ts";

/** What the line of `item` says while Settings has the reminder come `usual` days after, or never. */
export function planWords(
  t: TFunction,
  item: FollowTipItem | FollowUpPlanItem,
  locale: Locale,
  usual: number,
): string {
  if (item.kind === "followTip") return t("feed.followTip");
  const days = daysLong(item.days, locale);
  // The reminder got its day as the form was sent, and the person can change it since.
  if (item.open === undefined)
    return item.usual ? t("feed.planTookUsual") : t("feed.planned", { days });
  if (usual === 0) return t("feed.planOff");
  return item.usual
    ? t("feed.planBack", { days: daysLong(usual, locale) })
    : t("feed.plan", { days });
}
