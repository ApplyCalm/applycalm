// The mark and the words of the one line over a page of the other computer (phone-side/live/line.ts).
import type { Line } from "@applycalm/core/phone-side/live/line";
import type { TFunction } from "i18next";
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  Clock,
  Hand,
  Info,
  Lock,
  type LucideIcon,
  MessageSquare,
  PenLine,
} from "lucide-react";

interface LineLook {
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly words: string;
}

const looksAgain = { icon: CircleAlert, tone: "text-attention" };
const holds = { icon: CirclePause, tone: "text-attention" };
const asks = { icon: MessageSquare, tone: "text-attention" };
const locked = { icon: Lock, tone: "text-attention" };
const has = { icon: Hand, tone: "text-ink" };

const looks = (t: TFunction, computer: string): Readonly<Record<Line, LineLook>> => ({
  asks: { icon: Clock, tone: "text-ink-muted", words: t("other.page.line.asks", { computer }) },
  message: { ...asks, words: t("other.page.line.message") },
  messageThere: { ...asks, words: t("other.page.line.messageThere", { computer }) },
  held: { ...holds, words: t("other.page.line.held") },
  takeToSend: { ...holds, words: t("other.page.line.takeToSend") },
  stands: { ...holds, words: t("other.page.line.stands", { computer }) },
  notOpened: { ...looksAgain, words: t("other.page.line.notOpened") },
  takeNotOpened: { ...looksAgain, words: t("other.page.line.takeNotOpened") },
  notOpenedThere: { ...looksAgain, words: t("other.page.line.notOpenedThere", { computer }) },
  crashed: { ...looksAgain, words: t("other.page.line.crashed") },
  takeCrashed: { ...looksAgain, words: t("other.page.line.takeCrashed") },
  crashedThere: { ...looksAgain, words: t("other.page.line.crashedThere", { computer }) },
  review: { ...has, words: t("other.page.line.review") },
  yours: { ...has, words: t("other.page.line.yours") },
  late: {
    icon: Clock,
    tone: "text-attention",
    words: t("other.page.line.late", { computer }),
  },
  working: { icon: PenLine, tone: "text-link", words: t("frame.signs.agentWorks") },
  ownSetup: { ...locked, words: t("other.page.line.ownSetup", { computer }) },
  pointing: { ...locked, words: t("other.page.line.pointing", { computer }) },
  took: { ...has, words: t("other.page.line.took") },
  takeFirst: { icon: Hand, tone: "text-attention", words: t("other.page.line.takeFirst") },
  missed: { ...looksAgain, words: t("other.page.line.missed") },
  formChanged: { ...looksAgain, words: t("browser.formChanged") },
  unheard: { ...looksAgain, words: t("other.page.line.unheard") },
  taken: { ...looksAgain, words: t("other.page.line.taken") },
  refused: {
    icon: CircleAlert,
    tone: "text-danger",
    words: t("other.page.line.refused", { computer }),
  },
  unsure: { ...looksAgain, words: t("other.page.line.unsure", { computer }) },
  lost: { ...looksAgain, words: t("other.page.line.lost") },
  cut: { ...looksAgain, words: t("other.page.line.cut") },
  tapFirst: { ...looksAgain, words: t("other.page.line.tapFirst") },
  listGone: { ...looksAgain, words: t("other.page.line.listGone") },
  formSent: {
    icon: CircleCheck,
    tone: "text-success",
    words: t("other.page.line.formSent"),
  },
  maybeSent: { ...looksAgain, words: t("other.page.line.maybeSent") },
});

/** Without a line nobody has the page, and the row says how the person gets to use it. */
export const lineLook = (t: TFunction, line: Line | undefined, computer: string): LineLook =>
  line === undefined
    ? { icon: Info, tone: "text-ink-muted", words: t("other.page.line.take") }
    : looks(t, computer)[line];
