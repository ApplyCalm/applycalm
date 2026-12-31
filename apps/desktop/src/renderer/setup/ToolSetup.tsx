// What the person does to get one AI program ready, inside its card: install it, then sign in.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { CliCatalog } from "../../shared/settings.ts";
import { CliAccount } from "../settings/providers/CliAccount.tsx";
import type { CliView } from "../settings/providers/cli-models.ts";
import { NoModelsRow } from "../settings/providers/CliRows.tsx";
import { ChoicePicker } from "../settings/providers/CodexControls.tsx";
import {
  type CodexDetailProps,
  StatusRow,
  useCodexWords,
} from "../settings/providers/CodexDetail.tsx";
import { foundWords, InstallButtons, NoticeLine } from "../settings/providers/DetailParts.tsx";
import { overviewOf } from "../settings/providers/provider-status.ts";
import { cliWords } from "../settings/providers/provider-words.ts";
import { codexPageProps } from "../settings/providers/codex-page.ts";
import type { ProvidersSectionProps } from "../settings/providers/ProvidersSection.tsx";
import { TrainingNote } from "../workspace/TrainingNote.tsx";
import { SettingsRow } from "../settings/providers/SettingsRow.tsx";
import { type AiTool, codexInUse, codexState } from "./ai-tools.ts";

function notesOf(t: TFunction, tool: AiTool): readonly string[] {
  if (tool === "codex") return [t("setup.ai.codexPlans")];
  if (tool === "antigravity")
    return [
      t("setup.ai.geminiAccount"),
      t("setup.ai.geminiData"),
      t("setup.ai.geminiLinks"),
      t("setup.ai.openCodeWaits"),
    ];
  const words = cliWords(t, tool);
  const sharing = t("settings.providers.cli.sharing", words);
  if (tool === "claude") return [t("setup.ai.claudePlans"), sharing];
  return [sharing, t("settings.providers.cli.link", words)];
}

/** What the person should know before they install the program or sign in to it. */
export function ToolNotes({ tool }: { readonly tool: AiTool }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 px-4 py-3 text-small text-ink-muted">
      {notesOf(t, tool).map((note) => (
        <p key={note}>{note}</p>
      ))}
      {tool === "codex" ? <TrainingNote open={() => window.applycalm.openDataControls()} /> : null}
    </div>
  );
}

interface CodexRowProps {
  readonly page: CodexDetailProps;
  /** A row above already names the account. */
  readonly named: boolean;
}

function CodexStateRow({ page, named }: CodexRowProps) {
  const { t } = useTranslation();
  const words = useCodexWords(page);
  if (codexState(page.codex) !== "ready" || page.busy !== "none") return <StatusRow props={page} />;
  const title = named ? t("settings.providers.statusRow") : t("settings.providers.tool.account");
  return <SettingsRow title={title} part="codex-state" description={words} />;
}

/** Codex's install and sign-in, as Settings has them, for the account applications use. */
export function CodexSetup({ live }: { readonly live: ProvidersSectionProps }) {
  const { t } = useTranslation();
  const { account } = codexInUse(live);
  const named = live.accounts.list.length > 0;
  // Accounts are added in Settings, so no page here opens that dialog.
  const page = codexPageProps(live, account, t, () => undefined);
  const words = (
    <div className="flex flex-col gap-1">
      <p className="text-ink wrap-anywhere">{account?.name ?? t("composer.ownCodex")}</p>
      <p>{t("setup.ai.codexAccount")}</p>
    </div>
  );
  return (
    <>
      {named ? (
        <SettingsRow
          title={t("settings.providers.tool.account")}
          part="codex-account"
          description={words}
        />
      ) : null}
      <CodexStateRow page={page} named={named} />
    </>
  );
}

function InstallRow({ live, tool }: CliSetupProps) {
  const { t } = useTranslation();
  const read = live.installations?.(tool)?.read ?? live.read;
  const provider = overviewOf(read, tool);
  const installing = live.installing.has(tool);
  const notice = live.notices[tool];
  const { name } = cliWords(t, tool);
  const missing = read !== "checking" && provider.state !== "found";
  const installable = installing || (provider.state === "missing" && provider.installable);
  const words =
    read === "checking"
      ? t("settings.providers.checking")
      : read === "failed"
        ? t("settings.providers.checkFailed")
        : installable
          ? t("setup.ai.installHelp")
          : foundWords(t, provider, provider.state);
  // A program that is here and does not answer is not one to install.
  const title =
    provider.state === "error"
      ? t("settings.providers.statusRow")
      : t("setup.ai.installTitle", { name });
  return (
    <SettingsRow
      title={title}
      part="status"
      description={
        <div className="flex flex-col gap-1">
          {installing || notice === "installFailed" ? null : <p>{words}</p>}
          {notice === undefined ? null : <NoticeLine notice={notice} name={name} />}
        </div>
      }
      control={
        installing || missing ? (
          <InstallButtons
            installable={installable}
            installing={installing}
            onInstall={() => live.actions.onInstall(tool)}
            onCancel={() => live.actions.onCancelInstall(tool)}
            onGuide={() => live.actions.onGuide(tool)}
          />
        ) : undefined
      }
    />
  );
}

interface CliSetupProps {
  readonly live: ProvidersSectionProps;
  readonly tool: CliProvider;
}

interface CliModelProps {
  readonly view: CliView;
  readonly waiting: boolean;
  readonly retry: () => void;
  readonly model: string | undefined;
  readonly onModel: (model: string) => void;
}

/** The install, the sign-in and then the model of a provider with its own tool. */
export function CliSetup(props: CliSetupProps & CliModelProps) {
  const { live, tool, view } = props;
  const read = live.installations?.(tool)?.read ?? live.read;
  if (live.installing.has(tool) || overviewOf(read, tool).state !== "found")
    return <InstallRow live={live} tool={tool} />;
  return (
    <>
      <CliAccount provider={tool} view={view} waiting={props.waiting} signOut={false} />
      {view === "loading" || view.state === "signedOut" ? null : (
        <ModelRow {...props} view={view} />
      )}
    </>
  );
}

function ModelRow({
  tool,
  view,
  model,
  onModel,
  retry,
}: CliSetupProps & Omit<CliModelProps, "view"> & { readonly view: CliCatalog }) {
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  if (view.models.length === 0)
    return <NoModelsRow provider={tool} state={view.state} retry={retry} />;
  return (
    <SettingsRow
      title={title}
      description={t("setup.ai.modelHelp")}
      control={
        <ChoicePicker
          label={title}
          part="setup-model"
          disabled={false}
          selected={model ?? null}
          onPick={onModel}
          choices={view.models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
        />
      }
    />
  );
}
