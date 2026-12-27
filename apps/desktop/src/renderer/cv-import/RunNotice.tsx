import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { CircleAlert, FileSearch, Globe, type LucideIcon, RotateCcw, Send } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { RefusedReason } from "../../shared/import.ts";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { CodexSignInLink, ToolSignIn } from "../settings/providers/ToolSignIn.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import { useNowUntil } from "../use-now-until.ts";
import { whenWords } from "../when-words.ts";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { ProviderPlaces } from "../workspace/ProviderPlaces.tsx";
import { RunFixes } from "../workspace/RunFixes.tsx";
import type { ImportView } from "./view.ts";

interface NoticeProps {
  readonly icon: LucideIcon;
  readonly iconClass: string;
  readonly title: string;
  readonly children: ReactNode;
}

/** What became of the agent's run, above the files it was given. */
function Notice({ icon, iconClass, title, children }: NoticeProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-card border border-line bg-raised p-4"
    >
      <Icon icon={icon} className={`mt-0.5 ${iconClass}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-medium">{title}</p>
        {children}
      </div>
    </div>
  );
}

interface ProviderQuestionProps {
  readonly provider: string;
  /** ApplyCalm cannot tell the provider's address, so it asks before every run. */
  readonly eachTime: true | undefined;
  readonly confirm: (() => void) | undefined;
  /** Off while another agent is saved in this one's place. */
  readonly off: boolean;
}

/**
 * The person's Codex sends its runs to a provider other than OpenAI. ApplyCalm names it and asks
 * once before the first run, and again when the setting changes, or before every run when it cannot
 * tell the address (ARCHITECTURE §3.3).
 */
export function ProviderQuestion({ provider, eachTime, confirm, off }: ProviderQuestionProps) {
  const { t } = useTranslation();
  return (
    <Notice icon={Globe} iconClass="text-attention" title={t("import.providerTitle")}>
      <ProviderPlaces provider={provider} />
      <p className="text-small text-ink-muted">{t("import.providerWaits")}</p>
      <p className="text-small text-ink-muted">
        {eachTime ? t("import.providerEachTime") : t("import.providerOnce")}
      </p>
      <Button
        kind="main"
        icon={Send}
        pointing
        className="mt-2 w-fit"
        disabled={off}
        onClick={confirm}
      >
        {t("import.providerYes")}
      </Button>
    </Notice>
  );
}

/** Reads the files again, where the person reads that it failed. */
export interface AgainProps {
  readonly again: (() => void) | undefined;
  /** Off while a pick of another agent is saved. */
  readonly off: boolean;
}

function Again({ again, off }: AgainProps) {
  const { t } = useTranslation();
  if (again === undefined) return null;
  return (
    <Button size="small" icon={RotateCcw} disabled={off} onClick={again}>
      {t("import.findAgain")}
    </Button>
  );
}

interface RunRefusedProps extends AgainProps {
  readonly refused: Extract<ImportView, { step: "refused" }>;
  /** The provider with its own command line tool that ran, if one did. */
  readonly cli: CliProvider | undefined;
  /** The account the person added that ran, if one did. */
  readonly account: string | undefined;
}

/** What to do about a usage limit: wait for its time where that is known and still ahead. */
function useLimitWords(resetsAt: Date | undefined): string {
  const { t } = useTranslation();
  const locale = useLocale();
  const now = useNowUntil(resetsAt);
  if (resetsAt === undefined || resetsAt <= now) return t("import.refused.usageLimit");
  return t("import.refused.usageLimitAt", { when: whenWords(t, resetsAt, now, locale).when });
}

/** The agent would not run, why, and what the person can do before pressing Read my CVs again. */
export function RunRefused({ refused, cli, account, again, off }: RunRefusedProps) {
  const { t } = useTranslation();
  const { reason, resetsAt } = refused;
  const limit = useLimitWords(resetsAt);
  const tool = cliWords(t, cli ?? "claude");
  // Each reason's words by its whole key, so every message is found where it is used.
  const words: Record<Exclude<RefusedReason, "provider">, string> = {
    cliFailed: t("import.refused.cliFailed", tool),
    cliMissing: t("import.refused.cliMissing", tool),
    cliSignedOut: t("import.refused.cliSignedOut", tool),
    piEffort: t("import.refused.effort", { name: providerName(t, "pi") }),
    openCodeEffort: t("import.refused.effort", { name: providerName(t, "opencode") }),
    cliEffort: t("import.refused.effort", tool),
    piFailed: t("import.refused.piFailed"),
    openCodeCleanup: t("errors.openCodeCleanup"),
    openCodeFailed: t("import.refused.openCodeFailed"),
    codexMissing: t("import.refused.codexMissing"),
    signedOut: t("import.refused.signedOut"),
    signInLocked: t("import.refused.signInLocked"),
    serverName: t("import.refused.serverName"),
    homeChanged: t("import.refused.homeChanged"),
    folderUnusable: t("import.refused.folderUnusable"),
    accountFolderChanged: t("import.refused.accountFolderChanged"),
    stopped: t("import.refused.stopped"),
    usageLimit: limit,
  };
  const title =
    reason === "piFailed" || reason === "piEffort"
      ? t("import.piTitle")
      : reason.startsWith("openCode")
        ? t("import.openCodeTitle")
        : reason.startsWith("cli")
          ? t("import.cliTitle", { name: tool.name })
          : reason === "usageLimit"
            ? t("import.limitTitle")
            : t("import.refusedTitle");
  return (
    <Notice icon={CircleAlert} iconClass="text-attention" title={title}>
      <p className="text-small text-ink-muted">{words[reason]}</p>
      {reason === "cliSignedOut" && cli ? (
        <div className="mt-2">
          <ToolSignIn provider={cli} account={account} told />
        </div>
      ) : null}
      {reason === "signedOut" ? (
        <div className="mt-2">
          <CodexSignInLink account={account} />
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
        <Again again={again} off={off} />
        <RunFixes reason={reason} cli={cli} account={account} />
      </div>
    </Notice>
  );
}

/** The usual agent changed since the page named one, so nobody got the files. */
export function AgentChanged({ again, off }: AgainProps) {
  const { t } = useTranslation();
  return (
    <Notice icon={CircleAlert} iconClass="text-attention" title={t("import.agentChangedTitle")}>
      <p className="text-small text-ink-muted">{t("import.agentChangedHelp")}</p>
      <div className="mt-2 empty:hidden">
        <Again again={again} off={off} />
      </div>
    </Notice>
  );
}

/** The run ended and the agent handed back no entry. */
export function NothingFound() {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <Notice icon={FileSearch} iconClass="text-ink-muted" title={t("import.nothing")}>
      <p className="text-small text-ink-muted">{t("import.nothingHelp")}</p>
      <a
        href={`${base}profile`}
        className={`mt-2 inline-flex h-9 w-fit items-center rounded-control border border-line-strong bg-raised px-3 text-body font-medium text-ink hover:bg-lit ${FOCUS}`}
      >
        {t("import.openProfile")}
      </a>
    </Notice>
  );
}

/** Save failed, over the review the person can save again. It stays in sight as they scroll. */
export function SaveFailed() {
  const { t } = useTranslation();
  return (
    <div className="sticky top-0 z-10">
      <Notice icon={CircleAlert} iconClass="text-danger" title={t("import.saveFailed")}>
        <p className="text-small text-ink-muted">{t("import.saveFailedHelp")}</p>
      </Notice>
    </div>
  );
}

/** A step failed in the app itself: nothing was saved, and Read my CVs starts again. */
export function StepFailed({ again, off }: AgainProps) {
  const { t } = useTranslation();
  return (
    <Notice icon={CircleAlert} iconClass="text-danger" title={t("import.failedTitle")}>
      <p className="text-small text-ink-muted">
        {again === undefined ? t("import.failedFiles") : t("import.failedHelp")}
      </p>
      <div className="mt-2 empty:hidden">
        <Again again={again} off={off} />
      </div>
    </Notice>
  );
}
