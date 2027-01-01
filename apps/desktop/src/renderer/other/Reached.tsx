// What the other computer's pages say while it is not there: that what they show is old, or why
// they show nothing, each with the step that helps.
import { Button } from "@applycalm/ui";
import type { TFunction } from "i18next";
import {
  CircleAlert,
  Download,
  Info,
  LoaderCircle,
  type LucideIcon,
  Monitor,
  RotateCcw,
  Smartphone,
  Unplug,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { OtherComputer, PairedComputer } from "../../shared/other-computer.ts";
import { SaidLine } from "../turn/SaidLine.tsx";
import { CARD } from "../workspace/Cards.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { awayHelp, needsUpdateHere } from "./away-words.ts";
import { useHeld } from "./held.ts";
import { nameIn } from "./other-words.ts";

interface BannerProps {
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly words: string;
  /** What to check. Each text is a paragraph. */
  readonly help?: string | readonly string[] | undefined;
  readonly children?: ReactNode;
}

/** The paragraphs of `of`, or nothing where there are none. */
export function Help({ of, look }: { readonly of: BannerProps["help"]; readonly look: string }) {
  const parts = typeof of === "string" ? [of] : (of ?? []);
  return parts.map((words) => (
    <p key={words} className={`${look} text-pretty text-ink-muted`}>
      {words}
    </p>
  ));
}

/** One line over the page, with what the person can do about it. */
export function Banner({ icon, tone, words, help, children }: BannerProps) {
  return (
    <div className="flex flex-col gap-2 rounded-card border border-line-strong bg-raised p-3">
      <SaidLine icon={icon} tone={tone} words={words}>
        {children}
      </SaidLine>
      <Help of={help} look="ps-6 text-small" />
    </div>
  );
}

/** Calls the other computer, or reads what this one kept of it again. */
export const TRY_AGAIN = () => void window.applycalm.callComputerAgain();

export function TryNow() {
  const { t } = useTranslation();
  return (
    <Button size="small" icon={RotateCcw} onClick={TRY_AGAIN}>
      {t("other.tryNow")}
    </Button>
  );
}

/** A computer whose connection is not open. */
interface Lost extends Pick<PairedComputer, "server"> {
  readonly connection: Exclude<PairedComputer["connection"], "open">;
}

const WAITS = { icon: LoaderCircle, tone: "animate-spin text-link motion-reduce:animate-none" };
const NOT_THERE = { icon: Unplug, tone: "text-attention" };
const TOO_OLD = { icon: Download, tone: "text-attention" };

/** What to say of a connection that is not open, and what to check. */
export function lostWords(t: TFunction, lost: Lost, computer: string) {
  const words = {
    calling: { ...WAITS, words: t("other.calling", { computer }) },
    away: { ...NOT_THERE, words: t("other.away", { computer }), help: awayHelp(t, lost, computer) },
    updatePhone: { ...TOO_OLD, words: t("other.updateHere", { computer }) },
    updateComputer: { ...TOO_OLD, words: t("other.updateThere", { computer }) },
  };
  return words[lost.connection];
}

/** The way to this computer's own updates, where its ApplyCalm is the one that is too old. */
export function SeeUpdates({ view }: { readonly view: PairedComputer }) {
  const { t } = useTranslation();
  return needsUpdateHere(view) ? (
    <PageLink icon={Info} to="settings/about" words={t("other.openAbout")} />
  ) : null;
}

interface ConnectionProps {
  readonly view: PairedComputer;
  /** The page shows what it heard last, and a short break is not worth a word. */
  readonly over: boolean;
}

/** Why the other computer is not there, for as long as it is not. */
export function ConnectionSaid({ view, over }: ConnectionProps) {
  const { t } = useTranslation();
  const { connection } = view;
  const lost = useHeld(connection !== "open") || !over;
  if (connection === "open" || !lost) return null;
  return (
    <Banner {...lostWords(t, { ...view, connection }, nameIn(t, view))}>
      {connection === "calling" ? null : <TryNow />}
      <SeeUpdates view={view} />
    </Banner>
  );
}

interface EmptyProps extends Pick<BannerProps, "icon" | "tone" | "help" | "children"> {
  readonly title: string;
}

/** What the page says in place of applications. */
export function Empty({ icon: Shape, tone, title, help, children }: EmptyProps) {
  return (
    <div className={`${CARD} flex flex-col items-start gap-3`}>
      <div className="flex items-start gap-2">
        <Shape aria-hidden className={`mt-1 size-4 shrink-0 ${tone}`} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-heading font-medium text-pretty">{title}</h2>
          <Help of={help} look="text-body" />
        </div>
      </div>
      {children === undefined ? null : <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Where the other computer is added, or added again. */
function ToSettings({ words }: { readonly words: string }) {
  return <PageLink icon={Smartphone} kind="main" size="usual" to="settings/phones" words={words} />;
}

/** In place of everything, while this computer opens no other one's applications. */
export function NotPaired({ view }: { readonly view: Exclude<OtherComputer, PairedComputer> }) {
  const { t } = useTranslation();
  if (view.state === "starting") return null;
  if (view.state === "unreadable")
    return (
      <Empty
        icon={CircleAlert}
        tone="text-danger"
        title={t("other.unreadable")}
        help={t("other.unreadableHelp")}
      >
        <Button icon={RotateCcw} onClick={TRY_AGAIN}>
          {t("run.tryAgain")}
        </Button>
        <ToSettings words={t("other.openSettings")} />
      </Empty>
    );
  const removed = view.state === "alone" && view.removed;
  return (
    <Empty
      icon={removed ? Unplug : Monitor}
      tone={removed ? "text-attention" : "text-ink-muted"}
      title={removed ? t("other.removed") : t("other.none")}
      help={removed ? t("other.removedHelp") : t("other.noneHelp")}
    >
      <ToSettings words={removed ? t("other.openSettings") : t("other.add")} />
    </Empty>
  );
}
