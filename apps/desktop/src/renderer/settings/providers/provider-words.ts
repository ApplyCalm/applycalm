// The words and marks of the Providers section, each from a message key written out in full.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  CircleX,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import type { Told } from "../../../shared/helper-recipient.ts";
import type { NamedAgent } from "../../../shared/job.ts";
import type { AgentWords } from "../../preview/model.ts";
import { type FoundIn, type ProviderId, providerOf } from "../../../shared/providers.ts";

/** What a row of the provider list says about the provider. */
export type ProviderStatus =
  | "ready"
  | "signedOut"
  | "notSetUp"
  | "found"
  | "missing"
  | "error"
  | "homeChanged"
  | "folderUnusable"
  | "signInLocked"
  | "checking";

export function providerName(t: TFunction, id: ProviderId): string {
  const names: Record<ProviderId, string> = {
    codex: t("settings.providers.names.codex"),
    claude: t("settings.providers.names.claude"),
    antigravity: t("settings.providers.names.antigravity"),
    opencode: t("settings.providers.names.opencode"),
    grok: t("settings.providers.names.grok"),
    kiro: t("settings.providers.names.kiro"),
    pi: t("settings.providers.names.pi"),
  };
  return names[id];
}

/** The provider of `agent`, with the name of its Codex account where the person gave it one. */
export function agentName(t: TFunction, agent: NamedAgent): string {
  const provider = providerName(t, providerOf(agent));
  return agent.accountName === null
    ? provider
    : t("settings.providers.accountTitle", { provider, name: agent.accountName });
}

/**
 * What runs an agent: its Codex account, or the tool with the name of its added account. `marked`
 * has the provider's mark beside it, so that name stands alone.
 */
export function runnerName(
  t: TFunction,
  { name, ...source }: Pick<AgentWords, "pi" | "openCode" | "cli" | "name">,
  marked = false,
): string {
  const id = providerOf(source);
  if (id === "codex") return name ?? t("composer.ownCodex");
  const provider = providerName(t, id);
  if (name === null) return provider;
  return marked ? name : t("settings.providers.accountTitle", { provider, name });
}

/** A model as its provider's tool takes it. The provider is named beside it. */
export const shownModel = ({
  cli,
  model,
}: {
  readonly cli?: CliProvider | undefined;
  readonly model: string | null;
}) => (cli && model ? model.slice(cli.length + 1) : model);

/** What the words about a provider name: the tool, and who gets the data. */
export function cliWords(t: TFunction, id: CliProvider) {
  const vendors: Record<CliProvider, string> = {
    claude: t("settings.providers.cli.vendors.claude"),
    antigravity: t("settings.providers.cli.vendors.antigravity"),
    grok: t("settings.providers.cli.vendors.grok"),
    kiro: t("settings.providers.cli.vendors.kiro"),
  };
  return { name: providerName(t, id), vendor: vendors[id] };
}

/** Who gets an application's details through the agent, in the words of the agent menu's notice. */
export function sharingWords(t: TFunction, { pi, openCode, cli, model }: Told): string {
  const providers = model?.split("/")[0] ?? "";
  if (pi) return t("settings.providers.pi.sharing", { providers });
  if (openCode) return t("settings.providers.openCode.sharing", { providers });
  return cli
    ? t("settings.providers.cli.sharing", cliWords(t, cli))
    : t("settings.providers.codexSharing");
}

export function statusWord(t: TFunction, status: ProviderStatus): string {
  const words: Record<ProviderStatus, string> = {
    ready: t("settings.providers.status.ready"),
    signedOut: t("settings.providers.status.signedOut"),
    notSetUp: t("settings.providers.status.notSetUp"),
    found: t("settings.providers.status.found"),
    missing: t("settings.providers.status.missing"),
    error: t("settings.providers.status.error"),
    homeChanged: t("settings.providers.status.homeChanged"),
    folderUnusable: t("settings.providers.status.folderUnusable"),
    signInLocked: t("settings.providers.status.signInLocked"),
    checking: t("settings.providers.status.checking"),
  };
  return words[status];
}

/** The mark beside a status word, and its colour. The word carries the meaning. */
export const STATUS_MARKS: Record<ProviderStatus, { icon: LucideIcon; tone: string }> = {
  ready: { icon: CircleCheck, tone: "text-success" },
  signedOut: { icon: CircleAlert, tone: "text-attention" },
  notSetUp: { icon: CircleAlert, tone: "text-attention" },
  found: { icon: CircleQuestionMark, tone: "text-ink-muted" },
  missing: { icon: CircleDashed, tone: "text-ink-muted" },
  error: { icon: CircleX, tone: "text-danger" },
  homeChanged: { icon: CircleAlert, tone: "text-attention" },
  folderUnusable: { icon: CircleAlert, tone: "text-attention" },
  signInLocked: { icon: CircleAlert, tone: "text-attention" },
  checking: { icon: LoaderCircle, tone: "text-ink-muted" },
};

export type FoundByItself = Exclude<FoundIn, "configured">;

export function foundInWords(t: TFunction, foundIn: FoundByItself, name: string): string {
  const words: Record<FoundByItself, string> = {
    path: t("settings.providers.foundIn.path"),
    vendor: t("settings.providers.foundIn.vendor", { name }),
    desktopApp: t("settings.providers.foundIn.desktopApp", { name }),
  };
  return words[foundIn];
}
