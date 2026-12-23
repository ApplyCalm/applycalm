// What the agent asks before it acts, in a run with the person's own setup (ARCHITECTURE §3.3), as
// T3 Code's TimelinePendingApprovalRow.tsx shows it. A yes holds for this one request.
import type { AskAccess, AskChange, HarnessAsk } from "@applycalm/harness-bridge/asks";
import { Button, Icon } from "@applycalm/ui";
import { Check, Shield, ShieldQuestionMark, X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import type { WaitingApproval } from "../../shared/approvals.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { ApprovalItem } from "./approval-item.ts";
import { ApprovalQuestions } from "./ApprovalQuestions.tsx";
import { LineText, LongText, ScrollBox } from "./ApprovalText.tsx";
import { approvalLine, approvalTitle } from "./approval-words.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { useApprovalAnswer } from "./use-approval-answer.ts";
import { When } from "./When.tsx";

type Ask<K extends HarnessAsk["kind"]> = Extract<HarnessAsk, { readonly kind: K }>;

/** The most files or places a card lists. It says how many more there are. */
const MOST_ROWS = 200;

function Part({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <>
      <h3 className="mt-3 text-small font-medium text-ink-muted">{label}</h3>
      {children}
    </>
  );
}

/** A folder, a site or a tool's name under its label, or nothing. */
function Line({ label, text }: { readonly label: string; readonly text: string | undefined }) {
  if (text === undefined) return null;
  return (
    <Part label={label}>
      <p className="mt-1 text-body">
        <LineText text={text} />
      </p>
    </Part>
  );
}

interface TextProps {
  readonly label: string;
  readonly text: string | undefined;
  readonly words?: boolean;
}

function Text({ label, text, words = false }: TextProps) {
  if (text === undefined) return null;
  return (
    <Part label={label}>
      <LongText text={text} label={label} words={words} />
    </Part>
  );
}

interface Row {
  /** What the agent wants to do there. */
  readonly does: string;
  readonly path?: string;
  /** Where a file it moves goes. */
  readonly to?: string | undefined;
}

function Rows({ label, rows }: { readonly label: string; readonly rows: readonly Row[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const more = rows.length - MOST_ROWS;
  if (rows.length === 0) return null;
  return (
    <Part label={label}>
      <ScrollBox label={label}>
        <ul className="flex flex-col gap-1">
          {rows.slice(0, MOST_ROWS).map(({ does, path, to }, index) => (
            <li key={index} className="flex flex-wrap gap-x-2">
              <span className="text-ink-muted">{does}</span>
              {path === undefined ? null : <LineText text={path} />}
              {to === undefined ? null : (
                <>
                  <span className="text-ink-muted">{t("approval.move")}</span>
                  <LineText text={to} />
                </>
              )}
            </li>
          ))}
        </ul>
      </ScrollBox>
      {more > 0 ? (
        <p className="mt-1 text-small text-attention">
          {t("approval.notShown", { number: count(more, locale) })}
        </p>
      ) : null}
    </Part>
  );
}

function Access({ access }: { readonly access: readonly AskAccess[] }) {
  const { t } = useTranslation();
  const does = { read: t("approval.read"), write: t("approval.write"), block: t("approval.block") };
  const rows = access.map((one) =>
    one.to === "network" ? { does: t("approval.network") } : { does: does[one.to], path: one.path },
  );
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
  return <Rows label={t("approval.filesLabel")} rows={rows} />;
}

function Command({ ask }: { readonly ask: Ask<"command"> }) {
  const { t } = useTranslation();
  const label = ask.typed ? t("approval.typingLabel") : t("approval.commandLabel");
  return (
    <>
      <Text label={label} text={ask.command} />
      <Line label={t("approval.siteLabel")} text={ask.site} />
      <Line label={t("approval.folder")} text={ask.cwd} />
      <Access access={ask.access} />
    </>
  );
}

function Server({ ask }: { readonly ask: Ask<"server"> }) {
  const { t } = useTranslation();
  return (
    <>
      <Line label={t("approval.tool")} text={ask.server} />
      <Text label={t("approval.message")} text={ask.message} words />
      <Text label={t("approval.toolGets")} text={ask.toolGets} />
      <Text label={t("approval.sends")} text={ask.sends} />
    </>
  );
}

/** What a yes to `ask` lets the agent do. */
function Asked({ ask }: { readonly ask: Exclude<HarnessAsk, { kind: "questions" }> }) {
  const { t } = useTranslation();
  if (ask.kind === "server") return <Server ask={ask} />;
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

function YesOrNo({ waiting }: { readonly waiting: WaitingApproval }) {
  const { t } = useTranslation();
  const { off, answer } = useApprovalAnswer(waiting);
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button kind="main" icon={Check} disabled={off} onClick={() => answer({ allowed: true })}>
        {t("approval.allow")}
      </Button>
      <Button disabled={off} onClick={() => answer({ allowed: false })}>
        {t("approval.refuse")}
      </Button>
    </div>
  );
}

/** The line a request that is over leaves in the feed. */
function Over({ item }: { readonly item: ApprovalItem }) {
  const { t } = useTranslation();
  const { asked, outcome } = approvalLine(t, item);
  const allowed = item.answer === "allowed";
  const refused = item.answer === undefined ? Shield : X;
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon
        icon={allowed ? Check : refused}
        className={`mt-0.5 self-start ${allowed ? "text-success" : "text-ink-muted"}`}
      />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="min-w-0 wrap-anywhere">{asked}</span>
        {outcome === undefined ? null : <span className="text-ink-muted">{outcome}</span>}
      </span>
    </p>
  );
}

function Waiting({ waiting }: { readonly waiting: WaitingApproval }) {
  const { t } = useTranslation();
  const title = useId();
  const { ask } = waiting;
  return (
    <article className={CARD} aria-labelledby={title} data-part="approval">
      <h2 className={`flex items-start gap-2 text-pretty ${HEADING}`}>
        <Icon icon={ShieldQuestionMark} className="mt-1 text-attention" />
        <span id={title}>{approvalTitle(t, ask)}</span>
      </h2>
      {ask.kind === "questions" ? (
        <ApprovalQuestions waiting={waiting} questions={ask.questions} />
      ) : (
        <>
          <Asked ask={ask} />
          <YesOrNo waiting={waiting} />
        </>
      )}
    </article>
  );
}

export function ApprovalCard({ item }: { readonly item: ApprovalItem }) {
  return item.waiting === undefined ? <Over item={item} /> : <Waiting waiting={item.waiting} />;
}
