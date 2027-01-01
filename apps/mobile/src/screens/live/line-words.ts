import type { TFunction } from "i18next";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CirclePause from "lucide-react-native/icons/circle-pause";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Clock from "lucide-react-native/icons/clock";
import Hand from "lucide-react-native/icons/hand";
import Lock from "lucide-react-native/icons/lock";
import MessageSquare from "lucide-react-native/icons/message-square";
import PenLine from "lucide-react-native/icons/pen-line";
import type { Line } from "@applycalm/core/phone-side/live/line";
import type { Mark } from "../../parts/Marked.tsx";

const looksAgain = { icon: CircleAlert, tone: "attention" } as const;
const holds = { icon: CirclePause, tone: "attention" } as const;

/** The mark and the words of each line under the page. */
export const lineLooks = (
  t: TFunction,
): Readonly<Record<Line, Mark & { readonly text: string }>> => ({
  asks: { icon: Clock, tone: "inkMuted", text: t("live.waits") },
  message: { icon: MessageSquare, tone: "attention", text: t("live.takeToAnswer") },
  messageThere: { icon: MessageSquare, tone: "attention", text: t("live.answerThere") },
  held: { ...holds, text: t("live.held") },
  takeToSend: { ...holds, text: t("live.takeToSend") },
  stands: { ...holds, text: t("live.stands") },
  notOpened: { ...looksAgain, text: t("live.notOpened") },
  takeNotOpened: { ...looksAgain, text: t("live.takeNotOpened") },
  notOpenedThere: { ...looksAgain, text: t("live.notOpenedThere") },
  crashed: { ...looksAgain, text: t("live.crashed") },
  takeCrashed: { ...looksAgain, text: t("live.takeCrashed") },
  crashedThere: { ...looksAgain, text: t("live.crashedThere") },
  review: { icon: Hand, tone: "ink", text: t("live.review") },
  yours: { icon: Hand, tone: "ink", text: t("browser.personDriving") },
  late: { icon: Clock, tone: "attention", text: t("live.late") },
  working: { icon: PenLine, tone: "inkMuted", text: t("announce.working") },
  ownSetup: { icon: Lock, tone: "attention", text: t("live.ownSetup") },
  pointing: { icon: Lock, tone: "attention", text: t("live.pointing") },
  took: { icon: Hand, tone: "ink", text: t("live.told.took") },
  takeFirst: { icon: Hand, tone: "attention", text: t("live.told.takeFirst") },
  missed: { ...looksAgain, text: t("live.told.missed") },
  formChanged: { ...looksAgain, text: t("browser.formChanged") },
  unheard: { ...looksAgain, text: t("live.told.unheard") },
  taken: { ...looksAgain, text: t("live.told.taken") },
  unsure: { ...looksAgain, text: t("live.told.unsure") },
  lost: { ...looksAgain, text: t("live.told.lost") },
  refused: { icon: CircleAlert, tone: "danger", text: t("live.told.refused") },
  cut: { ...looksAgain, text: t("live.told.cut") },
  tapFirst: { ...looksAgain, text: t("live.told.tapFirst") },
  formSent: { icon: CircleCheck, tone: "success", text: t("live.told.formSent") },
  maybeSent: { ...looksAgain, text: t("live.told.maybeSent") },
  listGone: { ...looksAgain, text: t("live.told.listGone") },
});
