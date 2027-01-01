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
import { lineTexts } from "./line-texts.ts";

const looksAgain = { icon: CircleAlert, tone: "attention" } as const;
const holds = { icon: CirclePause, tone: "attention" } as const;

const LINE_MARKS: Readonly<Record<Line, Mark>> = {
  asks: { icon: Clock, tone: "inkMuted" },
  message: { icon: MessageSquare, tone: "attention" },
  messageThere: { icon: MessageSquare, tone: "attention" },
  held: holds,
  takeToSend: holds,
  stands: holds,
  notOpened: looksAgain,
  takeNotOpened: looksAgain,
  notOpenedThere: looksAgain,
  crashed: looksAgain,
  takeCrashed: looksAgain,
  crashedThere: looksAgain,
  review: { icon: Hand, tone: "ink" },
  yours: { icon: Hand, tone: "ink" },
  late: { icon: Clock, tone: "attention" },
  working: { icon: PenLine, tone: "inkMuted" },
  ownSetup: { icon: Lock, tone: "attention" },
  pointing: { icon: Lock, tone: "attention" },
  took: { icon: Hand, tone: "ink" },
  takeFirst: { icon: Hand, tone: "attention" },
  missed: looksAgain,
  formChanged: looksAgain,
  unheard: looksAgain,
  taken: looksAgain,
  unsure: looksAgain,
  lost: looksAgain,
  refused: { icon: CircleAlert, tone: "danger" },
  cut: looksAgain,
  tapFirst: looksAgain,
  formSent: { icon: CircleCheck, tone: "success" },
  maybeSent: looksAgain,
  listGone: looksAgain,
};

/** The mark and the words of `line` under the page. */
export const lineLook = (t: TFunction, line: Line) => ({
  ...LINE_MARKS[line],
  text: lineTexts(t)[line],
});
