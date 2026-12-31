// What each thing that waits asks for, in words, an icon and the colour the desktop has for it.
import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleX from "lucide-react-native/icons/circle-x";
import FileText from "lucide-react-native/icons/file-text";
import MessageCircleQuestionMark from "lucide-react-native/icons/message-circle-question-mark";
import Monitor from "lucide-react-native/icons/monitor";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import type { Mark } from "../parts/Marked.tsx";
import type { NeedLine } from "@applycalm/core/phone-link/need-lines";
import { needTexts } from "./need-texts.ts";

export const needWords = (t: TFunction, line: NeedLine): string => needTexts(t)[line];

export function needMark(line: NeedLine): Mark {
  if (line === "ready" || line === "emailMade" || line === "packMade")
    return { icon: CircleCheck, tone: "ready" };
  if (line === "failed") return { icon: CircleX, tone: "danger" };
  if (line === "onComputer") return { icon: Monitor, tone: "inkMuted" };
  if (line === "question") return { icon: MessageCircleQuestionMark, tone: "attention" };
  if (line === "site" || line === "otherSite" || line === "siteAgain")
    return { icon: ShieldCheck, tone: "attention" };
  if (line === "fit" || line === "cvChanges") return { icon: FileText, tone: "attention" };
  return { icon: CircleAlert, tone: "attention" };
}
