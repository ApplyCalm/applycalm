import { useTranslation } from "react-i18next";
import {
  PROVIDER_IDS,
  type ProviderId,
  type ProviderOverview,
  type ProvidersOverview,
} from "../../../shared/providers.ts";
import { type CodexActions, CodexDetail } from "./CodexDetail.tsx";
import { ProviderDetail, type ProviderNotice } from "./ProviderDetail.tsx";
import { type CheckPhase, codexStatus, type CodexView, providerStatus } from "./provider-status.ts";
import { type ProviderRow, ProvidersPanel } from "./ProvidersPanel.tsx";

/** The providers' check while it runs, when it fails, and its answer. */
export type ProvidersRead = ProvidersOverview | "checking" | "failed";

export interface ProvidersActions extends Omit<CodexActions, "onInstall" | "onGuide"> {
  readonly onRefresh: () => void;
  readonly onInstall: (id: ProviderId) => void;
  readonly onGuide: (id: ProviderId) => void;
}

export interface ProvidersSectionProps {
  readonly read: ProvidersRead;
  readonly selected: ProviderId;
  readonly codex: CodexView;
  readonly savedPath: string;
  readonly savedModel: string;
  readonly savedEffort: string;
  readonly savedSpeed: string;
  readonly signingIn: boolean;
  /** The providers whose Install this page started and that have not ended. */
  readonly installing: ReadonlySet<ProviderId>;
  readonly notices: Partial<Record<ProviderId, ProviderNotice>>;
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

function checkedTime(read: ProvidersRead, language: string): string | undefined {
  if (read === "checking" || read === "failed") return undefined;
  const parsed = new Date(read.checkedAt);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(parsed);
}

/** Settings' Providers: every provider the owner chose, found, installed and, for Codex, run. */
export function ProvidersSection(props: ProvidersSectionProps) {
  const { i18n } = useTranslation();
  const { read, codex, actions } = props;
  const phase = phaseOf(read);
  const rows: ProviderRow[] = PROVIDER_IDS.map((id) => {
    const provider = overviewOf(read, id);
    if (id !== "codex") {
      return { id, version: provider.version, status: providerStatus(provider, phase) };
    }
    const loaded = codex === "loading" || codex === "failed" ? undefined : codex;
    return {
      id,
      version: loaded?.version ?? provider.version,
      status: codexStatus(codex),
    };
  });
  const selected = overviewOf(read, props.selected);
  return (
    <ProvidersPanel
      rows={rows}
      selected={props.selected}
      checkedAt={checkedTime(read, i18n.language)}
      checking={read === "checking" || codex === "loading"}
      onRefresh={actions.onRefresh}
    >
      {props.selected === "codex" ? (
        <CodexDetail
          provider={selected}
          codex={codex}
          savedPath={props.savedPath}
          savedModel={props.savedModel}
          savedEffort={props.savedEffort}
          savedSpeed={props.savedSpeed}
          busy={
            props.signingIn ? "signingIn" : props.installing.has("codex") ? "installing" : "none"
          }
          notice={props.notices.codex}
          actions={{
            ...actions,
            onInstall: () => actions.onInstall("codex"),
            onGuide: () => actions.onGuide("codex"),
          }}
        />
      ) : (
        <ProviderDetail
          provider={selected}
          phase={phase}
          installing={props.installing.has(props.selected)}
          notice={props.notices[props.selected]}
          onInstall={() => actions.onInstall(props.selected)}
          onGuide={() => actions.onGuide(props.selected)}
        />
      )}
    </ProvidersPanel>
  );
}
