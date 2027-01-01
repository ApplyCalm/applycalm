import type { TFunction } from "i18next";
import type { Status } from "./rows.ts";

/** A status, or that the posting closed before the person applied. */
export type Standing = Status | "closed";

/** The desktop's own names for a status. */
export const statusWords = (t: TFunction): Readonly<Record<Standing, string>> => ({
  inbox: t("status.inbox"),
  inProgress: t("status.inProgress"),
  needsYou: t("status.needsYou"),
  ready: t("status.ready"),
  closed: t("record.postingClosed"),
  applied: t("status.applied"),
  interview: t("status.interview"),
  offer: t("status.offer"),
  archived: t("status.archived"),
});
