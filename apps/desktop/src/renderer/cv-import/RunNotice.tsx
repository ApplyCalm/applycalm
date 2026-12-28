import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import {
  CircleAlert,
  CircleStop,
  FileSearch,
  Globe,
  type LucideIcon,
  RotateCcw,
  Send,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { RefusedReason } from "../../shared/import.ts";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { CodexSignInLink, ToolSignIn } from "../settings/providers/ToolSignIn.tsx";
import { useLocale } from "../i18n.ts";
import { useNowUntil } from "../use-now-until.ts";
import { whenWords } from "../when-words.ts";
import { Button, Icon } from "@applycalm/ui";
import { StoppedAt } from "../workspace/EndLine.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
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
export function Notice({ icon, iconClass, title, children }: NoticeProps) {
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
  /** What is to be sent, as a question. */
  readonly title: string;
  readonly provider: string;
  /** ApplyCalm cannot tell the provider's address, so it asks before every run. */
  readonly eachTime: boolean | undefined;
  readonly confirm: (() => void) | undefined;
  /** Off while another agent is saved in this one's place. */
  readonly off?: boolean | undefined;
}

/**
 * The person's Codex sends its runs to a provider other than OpenAI. ApplyCalm names it and asks
 * once before the first run, and again when the setting changes, or before every run when it cannot
 * tell the address (ARCHITECTURE §3.3).
 */
export function ProviderQuestion(props: ProviderQuestionProps) {
  const { title, provider, eachTime, confirm, off = false } = props;
  const { t } = useTranslation();
  return (
    <Notice icon={Globe} iconClass="text-attention" title={title}>
      <ProviderPlaces provider={provider} />
      <p className="text-small text-ink-muted">{t("import.providerWaits")}</p>
      <p className="text-small text-ink-muted">
        {eachTime ? t("import.providerEachTime") : t("import.providerOnce")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button kind="main" icon={Send} pointing disabled={off} onClick={confirm}>
          {t("import.providerYes")}
        </Button>
        <RunFixes reason="provider" off={off} />
      </div>
    </Notice>
  );
}

/** Tries again, where the person reads that it failed. */
export interface AgainProps {
  readonly again: (() => void) | undefined;
  /** Off while a pick of another agent is saved. */
  readonly off?: boolean | undefined;
}

/** The same press by another name, and what stands after it, on a CV built with the agent. */
interface OwnWords {
  readonly name?: string | undefined;
  readonly help?: string | undefined;
}

function Again({ again, off = false, name }: AgainProps & { readonly name?: string | undefined }) {
  const { t } = useTranslation();
  if (again === undefined) return null;
  return (
    <Button size="small" icon={RotateCcw} disabled={off} onClick={again}>
      {name ?? t("import.findAgain")}
    </Button>
  );
}

/** What a run other than the CV import says in its own words. */
export interface RefusedWords {
  /** The button that runs it again. */
  readonly again: string;
  readonly usageLimit: string;
  readonly usageLimitAt: (when: string) => string;
  readonly stopped: string;
  /** What stands of the work so far, as the start of a sentence. */
  readonly kept: string;
}

interface RunRefusedProps extends AgainProps {
  readonly refused: Pick<
    Extract<ImportView, { step: "refused" }>,
    "reason" | "resetsAt" | "stoppedAt"
  >;
  readonly words?: RefusedWords;
  /** The agent menu itself, on a page that has none for the button to open. */
  readonly picker?: ReactNode;
  /** The provider with its own command line tool that ran, if one did. */
  readonly cli?: CliProvider | undefined;
  /** The account the person added that ran, if one did. */
  readonly account?: string | undefined;
}

/** What to do about a usage limit: wait for its time where that is known and still ahead. */
function useLimitWords(resetsAt: Date | undefined, own: RefusedWords | undefined): string {
  const { t } = useTranslation();
  const locale = useLocale();
  const now = useNowUntil(resetsAt);
  if (resetsAt === undefined || resetsAt <= now)
    return own?.usageLimit ?? t("import.refused.usageLimit");
  const { when } = whenWords(t, resetsAt, now, locale);
  return own?.usageLimitAt(when) ?? t("import.refused.usageLimitAt", { when });
}

/** The title of a refusal, which its first sentence does not say again. */
function useRefusedTitle(reason: RefusedReason, tool: string): string {
  const { t } = useTranslation();
  if (reason === "piFailed" || reason === "piEffort") return t("import.piTitle");
  if (reason.startsWith("openCode")) return t("import.openCodeTitle");
  if (reason.startsWith("cli")) return t("import.cliTitle", { name: tool });
  if (reason === "usageLimit") return t("import.limitTitle");
  if (reason === "stopped") return t("import.cliTitle", { name: providerName(t, "codex") });
  return t("import.refusedTitle");
}

/** The agent would not run, why, and what the person can do before running it again. */
export function RunRefused(props: RunRefusedProps) {
  const { refused, cli, account, again, off, picker, words: own } = props;
  const { t } = useTranslation();
  const { reason, resetsAt, stoppedAt } = refused;
  const limit = useLimitWords(resetsAt, own);
  const button = own?.again ?? t("import.findAgain");
  const kept = own?.kept ?? t("import.refused.kept");
  const tool = { ...cliWords(t, cli ?? "claude"), again: button, kept };
  // Each reason's words by its whole key, so every message is found where it is used.
  const words: Record<Exclude<RefusedReason, "provider">, string> = {
    cliFailed: t("import.refused.cliFailed", tool),
    cliMissing: t("import.refused.cliMissing", tool),
    cliSignedOut: t("import.refused.cliSignedOut", tool),
    piEffort: t("import.refused.effort", { ...tool, name: providerName(t, "pi") }),
    openCodeEffort: t("import.refused.effort", { ...tool, name: providerName(t, "opencode") }),
    cliEffort: t("import.refused.effort", tool),
    piFailed: t("import.refused.piFailed", tool),
    openCodeCleanup: t("errors.openCodeCleanup"),
    openCodeFailed: t("import.refused.openCodeFailed", tool),
    codexMissing: t("import.refused.codexMissing", tool),
    signedOut: t("import.refused.signedOut", tool),
    signInLocked: t("import.refused.signInLocked", tool),
    serverName: t("import.refused.serverName", tool),
    homeChanged: t("import.refused.homeChanged", tool),
    folderUnusable: t("import.refused.folderUnusable", tool),
    accountFolderChanged: t("import.refused.accountFolderChanged", tool),
    stopped: own?.stopped ?? t("import.refused.stopped"),
    usageLimit: limit,
  };
  const title = useRefusedTitle(reason, tool.name);
  return (
    <Notice icon={CircleAlert} iconClass="text-attention" title={title}>
      <p className="text-small text-ink-muted">{words[reason]}</p>
      {stoppedAt === undefined ? null : (
        <div className="mt-2">
          <StoppedAt step={stoppedAt} />
        </div>
      )}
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
        <Again again={again} off={off} name={own?.again} />
        <RunFixes reason={reason} cli={cli} account={account} picker={picker} />
      </div>
    </Notice>
  );
}

/** The usual agent changed since the page named one, so nobody got the files. */
export function AgentChanged({ again, off, name, help }: AgainProps & OwnWords) {
  const { t } = useTranslation();
  return (
    <Notice icon={CircleAlert} iconClass="text-attention" title={t("import.agentChangedTitle")}>
      <p className="text-small text-ink-muted">{help ?? t("import.agentChangedHelp")}</p>
      <div className="mt-2 empty:hidden">
        <Again again={again} off={off} name={name} />
      </div>
    </Notice>
  );
}

/** The run ended and the agent handed back no entry, as when the files hold none or it stopped early. */
export function NothingFound(props: AgainProps & OwnWords & { readonly title?: string }) {
  const { again, off, name, help, title } = props;
  const { t } = useTranslation();
  return (
    <Notice icon={FileSearch} iconClass="text-ink-muted" title={title ?? t("import.nothing")}>
      <p className="text-small text-ink-muted">{help ?? t("import.nothingHelp")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Again again={again} off={off} name={name} />
        <PageLink icon={UserRound} to="profile" words={t("import.openProfile")} />
      </div>
    </Notice>
  );
}

/** The person's Stop has ended the run. */
export function Stopped({ words }: { readonly words?: string | undefined }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-center gap-2 text-small">
      <Icon icon={CircleStop} className="text-ink-muted" />
      {words ?? t("import.stopped")}
    </p>
  );
}

/** Save failed, over the review the person can save again. It stays in sight as they scroll. */
export function SaveFailed({ given = false }: { readonly given?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="sticky top-0 z-10">
      <Notice
        icon={CircleAlert}
        iconClass="text-danger"
        title={given ? t("import.given.saveFailed") : t("import.saveFailed")}
      >
        <p className="text-small text-ink-muted">
          {given ? t("import.given.saveFailedHelp") : t("import.saveFailedHelp")}
        </p>
      </Notice>
    </div>
  );
}

/** The page could not read the import, which the main process still has. */
export function NotRead({ again }: Pick<AgainProps, "again">) {
  const { t } = useTranslation();
  return (
    <Notice icon={CircleAlert} iconClass="text-danger" title={t("import.unreadTitle")}>
      <p className="text-small text-ink-muted">{t("import.unreadHelp")}</p>
      <Button size="small" icon={RotateCcw} className="mt-2 w-fit" onClick={again}>
        {t("run.tryAgain")}
      </Button>
    </Notice>
  );
}

/** A step failed in the app itself: nothing was saved, and Read my CVs starts again. */
export function StepFailed({ again, off, name, help }: AgainProps & OwnWords) {
  const { t } = useTranslation();
  return (
    <Notice icon={CircleAlert} iconClass="text-danger" title={t("import.failedTitle")}>
      <p className="text-small text-ink-muted">
        {help ?? (again === undefined ? t("import.failedFiles") : t("import.failedHelp"))}
      </p>
      <div className="mt-2 empty:hidden">
        <Again again={again} off={off} name={name} />
      </div>
    </Notice>
  );
}
