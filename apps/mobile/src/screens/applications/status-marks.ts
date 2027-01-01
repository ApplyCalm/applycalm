// The marks beside the words of status-words.ts and line-words.ts. They stand apart, as no unit test
// can load their icons.
import Archive from "lucide-react-native/icons/archive";
import BadgeCheck from "lucide-react-native/icons/badge-check";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import CalendarOff from "lucide-react-native/icons/calendar-off";
import CheckCheck from "lucide-react-native/icons/check-check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import Clock from "lucide-react-native/icons/clock";
import Inbox from "lucide-react-native/icons/inbox";
import type { Mark } from "../../parts/Marked.tsx";
import type { Standing } from "./status-words.ts";

/** The desktop's own icon and colour for a status. */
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

/** An application that waits in the line. */
export const WAITS: Mark = { icon: Clock, tone: "inkMuted" };
