import type { TFunction } from "i18next";
import Archive from "lucide-react-native/icons/archive";
import BadgeCheck from "lucide-react-native/icons/badge-check";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import CalendarOff from "lucide-react-native/icons/calendar-off";
import CheckCheck from "lucide-react-native/icons/check-check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import Inbox from "lucide-react-native/icons/inbox";
import type { Mark } from "../../parts/Marked.tsx";
import type { Status } from "./rows.ts";

/** A status, or that the posting closed before the person applied. */
type Standing = Status | "closed";

/** The desktop's own names for it. */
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

/** The desktop's own icon and colour for it. */
export const STATUS_MARKS: Readonly<Record<Standing, Mark>> = {
  inbox: { icon: Inbox, tone: "inkMuted" },
  inProgress: { icon: CircleDashed, tone: "progress" },
  needsYou: { icon: CircleAlert, tone: "attention" },
  ready: { icon: CircleCheck, tone: "ready" },
  closed: { icon: CalendarOff, tone: "inkMuted" },
  applied: { icon: CheckCheck, tone: "success" },
  interview: { icon: CalendarDays, tone: "interview" },
  offer: { icon: BadgeCheck, tone: "success" },
  archived: { icon: Archive, tone: "inkMuted" },
};
