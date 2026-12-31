// What the agent asks before it acts, in a run with the person's own setup (ARCHITECTURE §3.3), as
// T3 Code's TimelinePendingApprovalRow.tsx shows it, and in the mode that asks before each step
// (§4.4). A yes holds for this one request.
import type { AskAccess, AskChange } from "@applycalm/harness-bridge/asks";
import { Button, Icon } from "@applycalm/ui";
import {
  Check,
  CornerUpLeft,
  FilePlus,
  GitFork,
  type LucideIcon,
  MessageSquareShare,
  Shield,
  ShieldQuestionMark,
  X,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WaitingApproval } from "../../shared/approvals.ts";
import { changedText } from "./approval-changes.ts";
import type { ApprovalItem } from "./approval-item.ts";
import { ApplicationLink } from "./ApplicationLink.tsx";
import { ApprovalQuestions } from "./ApprovalQuestions.tsx";
import { Line, Part, type Row, Rows, Text } from "./ApprovalParts.tsx";
import { ApprovalSteps } from "./ApprovalSteps.tsx";
import { type Judged, leavesOut, roomAt, ShownRoom } from "./approval-shown.ts";
import { approvalLine, approvalNote, approvalTitle } from "./approval-words.ts";
import { LineText } from "./ApprovalText.tsx";
import { useLocale } from "../i18n.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { type Answer, useApprovalAnswer } from "./use-approval-answer.ts";
import { When } from "./When.tsx";

type Ask<K extends Judged["kind"]> = Extract<Judged, { readonly kind: K }>;

function Access({ access }: { readonly access: readonly AskAccess[] }) {
  const { t } = useTranslation();
  const does = { read: t("approval.read"), write: t("approval.write"), block: t("approval.block") };
  const places = { temp: t("approval.tempFolder"), system: t("approval.systemFiles") };
  const rows = access.map((one): Row => {
    if (one.to === "network") return { does: t("approval.network") };
    if ("place" in one) return { does: does[one.to], place: places[one.place] };
    return { does: does[one.to], path: one.path };
  });
  return <Rows label={t("approval.access")} rows={rows} />;
}

function Files({ changes }: { readonly changes: readonly AskChange[] }) {
  const { t } = useTranslation();
  const does = {
    add: t("approval.add"),
    update: t("approval.update"),
    delete: t("approval.delete"),
  };
  const rows = changes.map(({ change, path, movedTo }) => ({
    does: does[change],
    path,
    to: movedTo,
  }));
  const text = useMemo(() => changedText(changes), [changes]);
  return (
    <>
      <Rows label={t("approval.filesLabel")} rows={rows} />
      {text === undefined ? (
        <p className="mt-3 text-body text-pretty">{t("approval.noText")}</p>
      ) : (
        <Text label={t("approval.changesLabel")} text={text} />
      )}
    </>
  );
}

function Command({ ask }: { readonly ask: Ask<"command"> }) {
  const { t } = useTranslation();
  const label = ask.into === undefined ? t("approval.commandLabel") : t("approval.typingLabel");
  return (
    <>
      <Text label={t("approval.into")} text={ask.into} />
      <Text label={label} text={ask.command} />
      <Line label={t("approval.siteLabel")} text={ask.site} />
      <Line label={t("approval.folder")} text={ask.cwd} />
      <Access access={ask.access} />
    </>
  );
}

function Server({ ask }: { readonly ask: Ask<"server"> }) {
  const { t } = useTranslation();
  const note = approvalNote(t, ask);
  return (
    <>
      {ask.builtIn ? null : <Line label={t("approval.tool")} text={ask.server} />}
      <Line label={ask.builtIn ? t("approval.itsTool") : t("approval.action")} text={ask.tool} />
      <Text label={t("approval.message")} text={ask.message || undefined} words />
      <Text label={t("approval.toolGets")} text={ask.toolGets} />
      <Text label={t("approval.sends")} text={ask.sends} />
      {note === undefined ? null : <p className="mt-3 text-body text-pretty">{note}</p>}
    </>
  );
}

const NAMES = { role: "<role>", company: "<company>" };

/** The job on one line, so the buttons stay in sight, with its two names apart from the app's word. */
function JobNames({ ask }: { readonly ask: Ask<"application"> }) {
  const { t } = useTranslation();
  return (
    <p className="mt-3 text-body text-pretty">
      {t("feed.lookedName", NAMES)
        .split(/(<role>|<company>)/u)
        .map((part, index) => {
          if (part !== NAMES.role && part !== NAMES.company) return part;
          return (
            <span key={index} className="font-medium">
              <LineText text={part === NAMES.role ? ask.role : ask.company} words />
            </span>
          );
        })}
    </p>
  );
}

/** The card of a job an agent outside ApplyCalm suggests: who asks, and where the answer goes. */
interface FromOutside {
  readonly title: string;
  readonly send: (given: Answer) => Promise<void>;
}

/** What a yes does. Outside a run, "the agent" would read as the one that asks. */
function AddsWords({ link, outside }: { readonly link: boolean; readonly outside: boolean }) {
  const { t } = useTranslation();
  if (outside) return link ? t("outsideJob.adds") : t("outsideJob.addsNoLink");
  return link ? t("approval.adds") : t("approval.addsNoLink");
}

function NewApplication({
  ask,
  outside,
}: {
  readonly ask: Ask<"application">;
  readonly outside: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <JobNames ask={ask} />
      <Text label={t("approval.jobLink")} text={ask.link} />
      <p className="mt-3 text-body text-pretty">
        <AddsWords link={ask.link !== undefined} outside={outside} />
      </p>
    </>
  );
}

interface OtherProps {
  readonly label: string;
  readonly ask: Ask<"message" | "cvBack">;
}

/** The other application a request is about, which a press opens. */
function Other({ label, ask: { to: id, company, role } }: OtherProps) {
  return (
    <Part label={label}>
      <p className="mt-1 text-body">
        <ApplicationLink to={{ id, company, role }} />
      </p>
    </Part>
  );
}

/** The CV of a copy, for use in the original: which one that is, and what a yes does there. */
function CvBack({ ask }: { readonly ask: Ask<"cvBack"> }) {
  const { t } = useTranslation();
  return (
    <>
      <Other label={t("approval.original")} ask={ask} />
      <p className="mt-3 text-body text-pretty">{t("approval.cvBackDoes")}</p>
    </>
  );
}

/** A message for the agent of another application: which one, and all its words. */
function Message({ ask }: { readonly ask: Ask<"message"> }) {
  const { t } = useTranslation();
  return (
    <>
      <Other label={t("approval.messageTo")} ask={ask} />
      <Text label={t("approval.messageText")} text={ask.text} words />
      <p className="mt-3 text-body text-pretty">{t("approval.messageDoes")}</p>
    </>
  );
}

/** What a yes to `ask` lets the agent do. */
function Asked({ ask, outside }: { readonly ask: Judged; readonly outside: boolean }) {
  const { t } = useTranslation();
  if (ask.kind === "server") return <Server ask={ask} />;
  if (ask.kind === "steps")
    return (
      <>
        {ask.afterLook ? (
          <p className="mt-1 text-small text-pretty text-ink-muted">{t("approval.afterLook")}</p>
        ) : null}
        <ApprovalSteps steps={ask.steps} />
      </>
    );
  if (ask.kind === "application") return <NewApplication ask={ask} outside={outside} />;
  if (ask.kind === "message") return <Message ask={ask} />;
  if (ask.kind === "cvBack") return <CvBack ask={ask} />;
  if (ask.kind === "copy")
    return <p className="mt-3 text-body text-pretty">{t("approval.copyDoes")}</p>;
  return (
    <>
      {ask.kind === "command" ? <Command ask={ask} /> : null}
      {ask.kind === "files" ? <Files changes={ask.changes} /> : null}
      {ask.kind === "permissions" ? (
        <>
          <Access access={ask.access} />
          <Line label={t("approval.folder")} text={ask.cwd} />
        </>
      ) : null}
      <Text label={t("approval.reason")} text={ask.reason} words />
      {ask.kind === "permissions" ? (
        <p className="mt-3 text-body text-pretty">{t("approval.lasts")}</p>
      ) : null}
    </>
  );
}

interface MoreProps {
  /** Some of the request is still left out. */
  readonly partly: boolean;
  readonly onMore: () => void;
}

/** Says that a request is not shown whole and shows more of it, then that all of it is there. */
function ShowMore({ partly, onMore }: MoreProps) {
  const { t } = useTranslation();
  return (
    // The line stays when its button goes, so Allow once never comes under the pointer's next press.
    <div className="mt-4 flex min-h-8 flex-wrap items-center gap-2">
      <p role="status" className={`text-body text-pretty ${partly ? "text-attention" : ""}`}>
        {partly ? t("approval.partly") : t("approval.allShown")}
      </p>
      {partly ? <Button onClick={onMore}>{t("approval.showMore")}</Button> : null}
    </div>
  );
}

interface YesOrNoProps {
  readonly waiting: WaitingApproval;
  readonly ask: Judged;
  readonly outside: FromOutside | undefined;
}

/** The request, and its two answers. The yes waits until the card has shown all of it. */
function YesOrNo({ waiting, ask, outside }: YesOrNoProps) {
  const { t } = useTranslation();
  const { noNo, noYes, answer } = useApprovalAnswer(waiting, outside?.send);
  const [presses, setPresses] = useState(0);
  const room = useMemo(() => roomAt(presses), [presses]);
  const partly = useMemo(() => leavesOut(ask, room), [ask, room]);
  const many = ask.kind === "steps" && ask.steps.length > 1;
  const lasts = ask.kind === "server" && ask.lasts === true;
  const allows: Partial<Record<Judged["kind"], string>> = {
    ...(lasts ? { server: t("approval.allowWork") } : {}),
    permissions: t("approval.allowWork"),
    application: t("approval.addApplication"),
    message: t("approval.sendMessage"),
    copy: t("approval.makeCopy"),
    cvBack: t("fork.bringConfirm"),
    steps: many ? t("approval.allowAllSteps") : t("approval.allowSteps"),
  };
  const refuses: Partial<Record<Judged["kind"], string>> = {
    application: t("approval.addNothing"),
    message: t("approval.sendNothing"),
    copy: t("approval.makeNoCopy"),
    cvBack: t("approval.useNothing"),
  };
  return (
    <ShownRoom value={room}>
      <Asked ask={ask} outside={outside !== undefined} />
      {partly || presses > 0 ? (
        <ShowMore partly={partly} onMore={() => setPresses(presses + 1)} />
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          kind="main"
          icon={Check}
          disabled={noYes || partly}
          onClick={() => answer({ allowed: true })}
        >
          {allows[ask.kind] ?? t("approval.allow")}
        </Button>
        <Button disabled={noNo} onClick={() => answer({ allowed: false })}>
          {many ? t("approval.refuseAllSteps") : (refuses[ask.kind] ?? t("approval.refuse"))}
        </Button>
      </div>
    </ShownRoom>
  );
}

const ICONS: Partial<Record<WaitingApproval["ask"]["kind"], LucideIcon>> = {
  application: FilePlus,
  message: MessageSquareShare,
  copy: GitFork,
  cvBack: CornerUpLeft,
};

/** The line a request that is over leaves in the feed. */
function Over({ item }: { readonly item: ApprovalItem }) {
  const { t } = useTranslation();
  const { asked, named, outcome } = approvalLine(t, item);
  const allowed = item.answer === "allowed";
  const refused = item.answer === undefined ? Shield : X;
  // The application a suggestion became, or a message or a CV is for, which a press opens.
  const opens = item.added ?? item.to;
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon
        icon={allowed ? Check : refused}
        className={`mt-0.5 self-start ${allowed ? "text-success" : "text-ink-muted"}`}
      />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="min-w-0 wrap-anywhere">{asked}</span>
        {opens === undefined ? (
          named && <span className="min-w-0 wrap-anywhere">{named}</span>
        ) : (
          <ApplicationLink to={opens} />
        )}
        {outcome === undefined ? null : <span className="text-ink-muted">{outcome}</span>}
      </span>
    </p>
  );
}

interface WaitingCardProps {
  readonly waiting: WaitingApproval;
  readonly outside?: FromOutside;
}

export function WaitingCard({ waiting, outside }: WaitingCardProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const title = useId();
  const { ask } = waiting;
  return (
    <article className={CARD} aria-labelledby={title} data-part="approval">
      <h2 className={`flex items-start gap-2 text-pretty ${HEADING}`}>
        <Icon
          icon={ICONS[ask.kind] ?? ShieldQuestionMark}
          pointing={ask.kind === "message" || ask.kind === "cvBack"}
          className="mt-1 text-attention"
        />
        <span id={title}>{outside?.title ?? approvalTitle(t, ask, locale)}</span>
      </h2>
      {ask.kind === "questions" ? (
        <ApprovalQuestions waiting={waiting} questions={ask.questions} />
      ) : (
        <YesOrNo waiting={waiting} ask={ask} outside={outside} />
      )}
    </article>
  );
}

export function ApprovalCard({ item }: { readonly item: ApprovalItem }) {
  return item.waiting === undefined ? <Over item={item} /> : <WaitingCard waiting={item.waiting} />;
}
