// How the connection to the computer stands, in words, an icon and its colour.
import type { TFunction } from "i18next";
import type { LucideIcon } from "lucide-react-native";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Download from "lucide-react-native/icons/download";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Unplug from "lucide-react-native/icons/unplug";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import type { Colours } from "../../theme/tokens.ts";

interface Status {
  readonly icon: LucideIcon;
  readonly tone: keyof Colours;
  readonly text: string;
}

export const connectionWords = (t: TFunction): Readonly<Record<Connection, Status>> => ({
  open: { icon: CircleCheck, tone: "success", text: t("settings.open") },
  calling: { icon: RefreshCw, tone: "progress", text: t("settings.calling") },
  away: { icon: Unplug, tone: "attention", text: t("settings.away") },
  updatePhone: { icon: Download, tone: "attention", text: t("settings.updatePhone") },
  updateComputer: { icon: Download, tone: "attention", text: t("settings.updateComputer") },
});
