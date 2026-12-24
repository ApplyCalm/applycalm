// What each thing that waits asks for, in the words, icons and colours of the desktop's own notices
// (renderer/workspace/words.ts).
import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleX from "lucide-react-native/icons/circle-x";
import ClipboardCheck from "lucide-react-native/icons/clipboard-check";
import Clock from "lucide-react-native/icons/clock";
import Monitor from "lucide-react-native/icons/monitor";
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
    approval: t("needs.approval"),
    ready: t("needs.ready"),
    agent: t("needs.agent"),
    failed: t("needs.failed"),
    inLine: t("needs.inLine"),
    onComputer: t("needs.onComputer"),
  };
  return words[line];
}

export function needMark(line: NeedLine): Mark {
  if (line === "ready") return { icon: ClipboardCheck, tone: "ready" };
  if (line === "failed") return { icon: CircleX, tone: "danger" };
  if (line === "inLine") return { icon: Clock, tone: "inkMuted" };
  if (line === "onComputer") return { icon: Monitor, tone: "inkMuted" };
  return { icon: CircleAlert, tone: "attention" };
}
