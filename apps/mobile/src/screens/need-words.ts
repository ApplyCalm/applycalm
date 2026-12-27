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
import type { NeedLine } from "./need-lines.ts";

export function needWords(t: TFunction, line: NeedLine): string {
  const words: Readonly<Record<NeedLine, string>> = {
    question: t("needs.question"),
    site: t("needs.site"),
    otherSite: t("job.site"),
    fit: t("needs.fit"),
    cvChanges: t("needs.cvChanges"),
    helper: t("needs.helper"),
    form: t("needs.form"),
    refill: t("needs.refill"),
    siteAgain: t("needs.siteAgain"),
    approval: t("needs.approval"),
    ready: t("needs.ready"),
    emailMade: t("needs.emailMade"),
    packMade: t("needs.packMade"),
    agent: t("needs.agent"),
    failed: t("needs.failed"),
    next: t("needs.next"),
    onComputer: t("needs.onComputer"),
  };
  return words[line];
}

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
