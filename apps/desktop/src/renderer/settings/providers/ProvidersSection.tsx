import type { TFunction } from "i18next";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AccountColour, AccountLook } from "../../../shared/account-look.ts";
import type { ProviderId, ToolKey } from "../../../shared/providers.ts";
import type {
  CodexAccount,
  CodexAccountAdd,
  OpenCodeChoice,
  Settings,
} from "../../../shared/settings.ts";
import type { SetupAdd, SetupLook } from "../../../shared/setup-calls.ts";
import { elapsedShort, type Locale } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { addStep, CLOSED, opened, shut } from "./add-account-step.ts";
import { AddDialog } from "./AddDialog.tsx";
import type { AddOutcome } from "./add-problem.ts";
import { AddProviderDialog } from "./AddProviderDialog.tsx";
import { type CodexActions, CodexDetail } from "./CodexDetail.tsx";
import { codexPageProps } from "./codex-page.ts";
import type { CliProps } from "./CliRows.tsx";
import type { ProviderNotice } from "./DetailParts.tsx";
import type { PiProps } from "./PiRows.tsx";
import {
  addedOf,
  headerState,
  newestCheck,
  type ProviderRow,
  rowKey,
  rowsOf,
} from "./provider-rows.ts";
import type { CodexView, ProvidersRead } from "./provider-status.ts";
import type { LastAnswers } from "./last-answers.ts";
import { useOtherAgent } from "./other-agent.ts";
import { ProvidersPanel } from "./ProvidersPanel.tsx";
import { useSlowChecks } from "./slow-checks.ts";
import { ToolPage } from "./ToolPage.tsx";
import type { ToolSetups } from "./use-tool-setup.ts";

/** The Codex accounts the person added, the one runs use, and each one's check. */
export interface AccountsView {
  readonly list: readonly CodexAccount[];
  /** The account runs use, or null for the Codex in the person's own home. */
  readonly inUse: string | null;
  /** The look of the Codex in the person's own home, once they chose any of it. */
  readonly own?: AccountLook | undefined;
  readonly views: Readonly<Record<string, CodexView>>;
  /** The account whose folder holds the default Codex folder, null for none, undefined unknown. */
  readonly holder: string | null | undefined;
}

/** Each Codex action names its account, or null for the person's own Codex. */
export interface ProvidersActions extends Omit<
  CodexActions,
  | "onInstall"
  | "onCancelInstall"
  | "onGuide"
  | "onSignIn"
  | "onSignOut"
  | "onSignInKey"
  | "onRename"
  | "onColour"
  | "onShowDetails"
  | "onUse"
  | "onRemove"
  | "onStartAdd"
> {
  readonly onRefresh: () => void;
  readonly onInstall: (id: ProviderId) => void;
  readonly onCancelInstall: (id: ProviderId) => void;
  readonly onGuide: (id: ProviderId) => void;
  readonly onSignOut: (
    account: string | null,
    sharing: readonly string[],
    defaultId?: string,
  ) => void;
  readonly onSignIn: (account: string | null) => void;
  readonly onSignInKey: (account: string | null, apiKey: string) => void;
  readonly onRename: (account: string, name: string) => void;
  readonly onColour: (account: string | null, colour: AccountColour | null) => void;
  readonly onShowDetails: (account: string | null, show: boolean) => void;
  readonly onUse: (account: string | null) => void;
  /** `held` says the default Codex folder goes with the account's, so its check is stale. */
  readonly onRemove: (account: string, busy: () => void, held: boolean) => void;
  readonly onAddAccount: (request: CodexAccountAdd) => Promise<AddOutcome>;
  /** A Codex home folder the person picks, or undefined when they cancel. */
  readonly onBrowseHome: () => Promise<string | undefined>;
  /** Adds a setup of any provider, Codex's as one more account. */
  readonly onAddProvider: (add: SetupAdd) => Promise<AddOutcome>;
  /** A name or a colour of a setup of a provider other than Codex. */
  readonly onSetupLook: (look: SetupLook) => void;
  readonly onRemoveSetup: (id: string) => void;
}

export interface ProvidersSectionProps extends PiProps, CliProps {
  readonly installations?: (id: ToolKey) =>
    | {
        readonly read: ProvidersRead;
        readonly refreshing: boolean;
        readonly scanning: boolean;
        readonly asking: boolean;
      }
    | undefined;
  readonly read: ProvidersRead;
  /** Counts the checks of every row the page started, each of which reads the models again. */
  readonly generation?: number;
  /** Whether such a check still runs. Another one waits for it. */
  readonly full?: boolean;
  /** What the last checks said, which each part of the page shows until its own check answers. */
  readonly last?: LastAnswers | undefined;
  /** The time the words for the last check count from. */
  readonly now: Date;
  readonly selected: ProviderId;
  /** The agent that could not run, when the address asks for the others and names none to open. */
  readonly failed?: ProviderId | undefined;
  /** The setups the person added to a provider other than Codex, and the one Settings runs. */
  readonly added?: Pick<Settings, "setups" | "ownColours" | "agentSetup"> | undefined;
  /** The Codex account or the added setup the address names, if any. */
  readonly selectedAccount: string | undefined;
  /** The Codex in the person's own home. */
  readonly codex: CodexView;
  readonly accounts: AccountsView;
  readonly openCode?: OpenCodeChoice | undefined;
  readonly onOpenCode?: (choice: OpenCodeChoice) => void;
  /** What the person set for each tool itself, such as its path. */
  readonly setups: ToolSetups;
  readonly savedModel: string;
  readonly savedEffort: string;
  readonly savedSpeed: string;
  /** The row whose sign-in runs: "codex" for the person's own, or an account's id. */
  readonly signingIn: string | undefined;
  readonly signingOut: string | undefined;
  /** The row whose sign-in Codex gave its page, which the person can open again or copy. */
  readonly signInPage: string | undefined;
  /** The providers whose Install this page started and that have not ended. */
  readonly installing: ReadonlySet<ProviderId>;
  /** What each row last said, by the row's key. */
  readonly notices: Readonly<Partial<Record<string, ProviderNotice>>>;
  readonly actions: ProvidersActions;
}

/** "Checked 5m ago", as T3 Code words it, and "Checked just now" within the first minute. */
function checkedWords(
  t: TFunction,
  rows: readonly ProviderRow[],
  props: ProvidersSectionProps,
  locale: Locale,
) {
  const state = headerState(rows);
  if (state === "updating") return t("settings.providers.updating");
  if (state === "checking") return t("settings.providers.checking");
  const { now } = props;
  const at = newestCheck(props);
  if (at === undefined) return undefined;
  const time = elapsedShort(at, now, locale);
  return time === null
    ? t("settings.providers.checkedNow")
    : t("settings.providers.checkedAgo", { time });
}

/** The key of the row whose page shows: a setup the person added, or the provider's own. */
function pageKey(props: ProvidersSectionProps): ToolKey {
  const { selected, selectedAccount, accounts } = props;
  const added = selected === "codex" ? accounts.list : addedOf(props, selected);
  return added.find(({ id }) => id === selectedAccount)?.id ?? selected;
}

interface AddingProvider {
  readonly open: boolean;
  /** Counts the times it opened, each of which starts with empty fields. */
  readonly round: number;
  /** The account this round added. */
  readonly added?: string;
}

/** Add provider's dialog. A Codex account in a new folder goes on to its sign-in in Add account's. */
function useAddProviderDialog(props: ProvidersSectionProps, onSignsIn: (id: string) => void) {
  const [{ open, round, added }, show] = useState<AddingProvider>({ open: false, round: 0 });
  // Stays empty, so a dialog that added nothing gives the focus back to the button.
  const button = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const close = () => show((now) => ({ ...now, open: false }));
  // The dialog closes as the account's page shows, whose heading is there only then.
  if (open && added !== undefined && added === pageKey(props)) close();
  const dialog = (
    <AddProviderDialog
      key={round}
      open={open}
      setups={props.setups}
      onAdd={props.actions.onAddProvider}
      onAdded={(id, signsIn) => {
        show((now) => ({ ...now, open: !signsIn, added: id }));
        if (signsIn) onSignsIn(id);
      }}
      onClose={close}
      focusAfter={added === undefined ? button : headingRef}
    />
  );
  const onAdd = () => show(({ round: before }) => ({ open: true, round: before + 1 }));
  return { dialog, onAdd, headingRef };
}

/** Settings' Providers: every provider the owner chose, found, installed and, for Codex, run. */
export function ProvidersSection(props: ProvidersSectionProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [stage, setStage] = useState(CLOSED);
  const step = addStep(
    stage,
    stage.added === undefined ? undefined : props.accounts.views[stage.added],
  );
  // The account signed in, which ends the dialog as T3 Code's. Shut here, so a later check of the
  // account, which reads it as loading first, does not open it again.
  if (step === "done") setStage(shut);
  const { dialog, onAdd, headingRef } = useAddProviderDialog(props, (added) =>
    setStage((before) => ({ ...opened(before), added })),
  );
  const onStartAdd = () => setStage(opened);
  const { read, codex, actions, failed } = props;
  const rows = rowsOf(props);
  const slow = useSlowChecks(rows.filter(({ last }) => last !== undefined).map(rowKey));
  // Only this visit's checks choose the agent that opens.
  useOtherAgent(rowsOf({ ...props, last: undefined }), failed);
  const checking = read === "checking" || codex === "loading";
  const account =
    props.selected === "codex"
      ? props.accounts.list.find((candidate) => candidate.id === props.selectedAccount)
      : undefined;
  return (
    <>
      <ProvidersPanel
        rows={rows}
        selected={failed === undefined ? pageKey(props) : undefined}
        slow={slow}
        checked={checkedWords(t, rows, props, locale)}
        full={props.full ?? checking}
        onRefresh={actions.onRefresh}
        onAdd={onAdd}
      >
        {failed !== undefined ? (
          <p className="p-4 text-small text-ink-muted">
            {checking ? null : t("settings.providers.noneOpen")}
          </p>
        ) : props.selected === "codex" ? (
          <CodexDetail
            {...codexPageProps(props, account, t, onStartAdd)}
            slow={slow.has(account?.id ?? "codex")}
            headingRef={headingRef}
            pickerState={props.pickerState}
          />
        ) : (
          <ToolPage section={props} slow={slow} headingRef={headingRef} />
        )}
      </ProvidersPanel>
      <AddDialog
        section={props}
        onStartAdd={onStartAdd}
        headingRef={headingRef}
        stage={stage}
        step={step}
        setStage={setStage}
      />
      {dialog}
    </>
  );
}
