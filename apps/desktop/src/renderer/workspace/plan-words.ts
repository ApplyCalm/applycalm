// The words of what the agent scheduled for later, on its line and for a screen reader.
import type { TFunction } from "i18next";
import { daysLong, type Locale } from "../format.ts";
import type { FollowTipItem, FollowUpPlanItem } from "./agent-items.ts";

export function planWords(
  t: TFunction,
  item: FollowTipItem | FollowUpPlanItem,
  locale: Locale,
): string {
  if (item.kind === "followTip") return t("feed.followTip");
  return item.usual === true
    ? t("feed.planBack")
    : t("feed.plan", { days: daysLong(item.days, locale) });
}
