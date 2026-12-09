import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import {
  PROVIDER_IDS,
  type ProviderId,
  type ProviderOverview,
  type ProvidersOverview,
} from "../../../shared/providers.ts";
import type { CodexAccount, CodexAccountAdd, Language } from "../../../shared/settings.ts";
import { elapsedShort } from "../../format.ts";
import { useLanguage } from "../../i18n.ts";
import type { AddOutcome } from "./AddAccountRow.tsx";
import { type CodexActions, type CodexBusy, CodexDetail } from "./CodexDetail.tsx";
import { ProviderDetail, type ProviderNotice } from "./ProviderDetail.tsx";
import { type CheckPhase, codexStatus, type CodexView, providerStatus } from "./provider-status.ts";
import { type ProviderRow, ProvidersPanel } from "./ProvidersPanel.tsx";

/** The providers' check while it runs, when it fails, and its answer. */
export type ProvidersRead = ProvidersOverview | "checking" | "failed";

/** The Codex accounts the person added, the one runs use, and each one's check. */
export interface AccountsView {
  readonly list: readonly CodexAccount[];
  /** The account runs use, or null for the Codex in the person's own home. */
  readonly inUse: string | null;
  readonly views: Readonly<Record<string, CodexView>>;
}

/** Each Codex action names its account, or null for the person's own Codex. */
export interface ProvidersActions extends Omit<
  CodexActions,
  "onInstall" | "onCancelInstall" | "onGuide" | "onSignIn" | "onRename" | "onUse" | "onRemove"
> {
  readonly onRefresh: () => void;
  readonly onInstall: (id: ProviderId) => void;
  readonly onCancelInstall: (id: ProviderId) => void;
  readonly onGuide: (id: ProviderId) => void;
  readonly onSignIn: (account: string | null) => void;
  readonly onRename: (account: string, name: string) => void;
  readonly onUse: (account: string | null) => void;
  readonly onRemove: (account: string) => void;
  readonly onAddAccount: (request: CodexAccountAdd) => Promise<AddOutcome>;
}

export interface ProvidersSectionProps {
  readonly read: ProvidersRead;
  /** The time the words for the last check count from. */
  readonly now: Date;
  readonly selected: ProviderId;
  /** The Codex account the address names, if any. */
  readonly selectedAccount: string | undefined;
  /** The Codex in the person's own home. */
  readonly codex: CodexView;
  readonly accounts: AccountsView;
  readonly savedPath: string;
  readonly savedModel: string;
  readonly savedEffort: string;
  readonly savedSpeed: string;
  /** The row whose sign-in runs: "codex" for the person's own, or an account's id. */
  readonly signingIn: string | undefined;
  /** The row whose sign-in Codex gave its page, which the person can open again or copy. */
  readonly signInPage: string | undefined;
  /** The providers whose Install this page started and that have not ended. */
  readonly installing: ReadonlySet<ProviderId>;
  /** What each row last said, by the row's key. */
  readonly notices: Readonly<Partial<Record<string, ProviderNotice>>>;
  readonly actions: ProvidersActions;
}

/** What the list shows before the check answers: each provider, with nothing known. */
const unknown = (id: ProviderId): ProviderOverview => ({
  id,
  state: "missing",
  version: "",
  binaryPath: null,
  foundIn: null,
  desktopApp: false,
  installable: false,
});

function phaseOf(read: ProvidersRead): CheckPhase {
  if (read === "checking") return "checking";
  return read === "failed" ? "failed" : "answered";
}

function overviewOf(read: ProvidersRead, id: ProviderId): ProviderOverview {
  if (read === "checking" || read === "failed") return unknown(id);
  return read.providers.find((provider) => provider.id === id) ?? unknown(id);
}

/** When the check answered, or undefined while it runs, when it failed or with no date. */
export function checkedAtOf(read: ProvidersRead): Date | undefined {
  if (read === "checking" || read === "failed") return undefined;
  const parsed = new Date(read.checkedAt);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** "Checked 5m ago", as T3 Code words it, and "Checked just now" within the first minute. */
function checkedWords(t: TFunction, at: Date | undefined, now: Date, language: Language) {
  if (at === undefined) return undefined;
  const time = elapsedShort(at, now, language);
  return time === null
    ? t("settings.providers.checkedNow")
    : t("settings.providers.checkedAgo", { time });
}

const loadedOf = (view: CodexView) => (view === "loading" || view === "failed" ? undefined : view);

/** Each provider's row, with the Codex accounts after Codex's own. */
function rowsOf(props: ProvidersSectionProps): ProviderRow[] {
  const { read, codex, accounts } = props;
  const phase = phaseOf(read);
  return PROVIDER_IDS.flatMap((id): ProviderRow[] => {
    const provider = overviewOf(read, id);
    if (id !== "codex") {
      return [{ id, version: provider.version, status: providerStatus(provider, phase) }];
    }
    const own = {
      id,
      version: loadedOf(codex)?.version ?? provider.version,
      status: codexStatus(codex),
    };
    const added = accounts.list.map((account): ProviderRow => {
      const view = accounts.views[account.id] ?? "loading";
      return {
        id,
        account: { id: account.id, name: account.name },
        version: loadedOf(view)?.version ?? provider.version,
        status: codexStatus(view),
      };
    });
    return [own, ...added];
  });
}

/**
 * What a Codex page waits on. A sign-in on another page holds this one's controls too, as a new
 * model or path starts every check again, and the running sign-in would lose its Cancel.
 */
function codexBusy(signingIn: string | undefined, key: string, installing: boolean): CodexBusy {
  if (signingIn === key) return "signingIn";
  if (signingIn !== undefined) return "otherSignIn";
  return installing ? "installing" : "none";
}

/** The Codex page of the person's own home, or of \`account\`. */
function CodexPage(props: ProvidersSectionProps & { readonly account: CodexAccount | undefined }) {
  const { t } = useTranslation();
  const { account, accounts, actions } = props;
  const key = account?.id ?? "codex";
  const ref = account?.id ?? null;
  const inUse = accounts.list.find((candidate) => candidate.id === accounts.inUse);
  const busy = codexBusy(props.signingIn, key, props.installing.has("codex"));
  return (
    <CodexDetail
      provider={overviewOf(props.read, "codex")}
      codex={account === undefined ? props.codex : (accounts.views[account.id] ?? "loading")}
      savedPath={props.savedPath}
      savedModel={props.savedModel}
      savedEffort={props.savedEffort}
      savedSpeed={props.savedSpeed}
      busy={busy}
      signInPage={busy === "signingIn" && props.signInPage === key}
      notice={props.notices[key]}
      place={{
        account,
        anyAccount: accounts.list.length > 0,
        inUse: (inUse?.id ?? null) === ref,
        inUseName: inUse?.name ?? t("settings.providers.ownCodex"),
      }}
      actions={{
        ...actions,
        onInstall: () => actions.onInstall("codex"),
        onCancelInstall: () => actions.onCancelInstall("codex"),
        onGuide: () => actions.onGuide("codex"),
        onSignIn: () => actions.onSignIn(ref),
        onRename: (name) => (ref === null ? undefined : actions.onRename(ref, name)),
        onUse: () => actions.onUse(ref),
        onRemove: () => (ref === null ? undefined : actions.onRemove(ref)),
      }}
    />
  );
}

/** Settings' Providers: every provider the owner chose, found, installed and, for Codex, run. */
export function ProvidersSection(props: ProvidersSectionProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { read, codex, actions } = props;
  const account =
    props.selected === "codex"
      ? props.accounts.list.find((candidate) => candidate.id === props.selectedAccount)
      : undefined;
  return (
    <ProvidersPanel
      rows={rowsOf(props)}
      selected={account?.id ?? props.selected}
      checked={checkedWords(t, checkedAtOf(read), props.now, language)}
      checking={read === "checking" || codex === "loading"}
      onRefresh={actions.onRefresh}
    >
      {props.selected === "codex" ? (
        <CodexPage {...props} account={account} />
      ) : (
        <ProviderDetail
          provider={overviewOf(read, props.selected)}
          phase={phaseOf(read)}
          installing={props.installing.has(props.selected)}
          notice={props.notices[props.selected]}
          onInstall={() => actions.onInstall(props.selected)}
          onCancelInstall={() => actions.onCancelInstall(props.selected)}
          onGuide={() => actions.onGuide(props.selected)}
        />
      )}
    </ProvidersPanel>
  );
}
