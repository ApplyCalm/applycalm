import type { TFunction } from "i18next";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PROVIDER_IDS, type ProviderId } from "../../../shared/providers.ts";
import {
  type AccountColour,
  type AccountLook,
  cliOf,
  colourOf,
  type OpenCodeChoice,
  type CodexAccount,
  type CodexAccountAdd,
} from "../../../shared/settings.ts";
import { elapsedShort, type Locale } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { type AddStage, type AddStep, addStep, CLOSED, opened, shut } from "./add-account-step.ts";
import { AddAccountDialog, type AddOutcome } from "./AddAccountDialog.tsx";
import {
  type CodexActions,
  type CodexBusy,
  CodexDetail,
  type CodexDetailProps,
  StatusRow,
} from "./CodexDetail.tsx";
import type { CliProps } from "./CliRows.tsx";
import type { PiProps } from "./PiRows.tsx";
import { ProviderDetail, type ProviderNotice } from "./ProviderDetail.tsx";
import {
  type CheckPhase,
  codexStatus,
  type CodexView,
  overviewOf,
  providerStatus,
  type ProvidersRead,
} from "./provider-status.ts";
import { type LastAnswers, toolRead } from "./last-answers.ts";
import { useOtherAgent } from "./other-agent.ts";
import { providerName } from "./provider-words.ts";
import { type ProviderRow, ProvidersPanel } from "./ProvidersPanel.tsx";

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
}

export interface ProvidersSectionProps extends PiProps, CliProps {
  readonly installations?: (
    id: ProviderId,
  ) =>
    | { readonly read: ProvidersRead; readonly refreshing: boolean; readonly scanning: boolean }
    | undefined;
  readonly read: ProvidersRead;
  /** What the last checks said, which each part of the page shows until its own check answers. */
  readonly last?: LastAnswers | undefined;
  /** The time the words for the last check count from. */
  readonly now: Date;
  readonly selected: ProviderId;
  /** The agent that could not run, when the address asks for the others and names none to open. */
  readonly failed?: ProviderId | undefined;
  /** The Codex account the address names, if any. */
  readonly selectedAccount: string | undefined;
  /** The Codex in the person's own home. */
  readonly codex: CodexView;
  readonly accounts: AccountsView;
  readonly openCode?: OpenCodeChoice | undefined;
  readonly onOpenCode?: (choice: OpenCodeChoice) => void;
  readonly savedPath: string;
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

function phaseOf(read: ProvidersRead): CheckPhase {
  if (read === "checking") return "checking";
  return read === "failed" ? "failed" : "answered";
}

/** When the check answered, or undefined while it runs, when it failed or with no date. */
export function checkedAtOf(read: ProvidersRead): Date | undefined {
  if (read === "checking" || read === "failed") return undefined;
  const parsed = new Date(read.checkedAt);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** "Checked 5m ago", as T3 Code words it, and "Checked just now" within the first minute. */
function checkedWords(t: TFunction, at: Date | undefined, now: Date, locale: Locale) {
  if (at === undefined) return undefined;
  const time = elapsedShort(at, now, locale);
  return time === null
    ? t("settings.providers.checkedNow")
    : t("settings.providers.checkedAgo", { time });
}

const loadedOf = (view: CodexView) => (view === "loading" || view === "failed" ? undefined : view);

/** One provider's check: this visit's answer, or the last one until it comes. */
const readOf = ({ installations, last, read }: ProvidersSectionProps, id: ProviderId) =>
  toolRead(installations?.(id)?.read ?? read, last?.toolOf(id));

/**
 * A Codex row's check, by the row's key. A sign-in or sign-out under way makes the last one old,
 * and only a new check settles which account a key without an answer left there.
 */
function viewOf(props: ProvidersSectionProps, key: string): CodexView {
  const { accounts, codex, last, notices } = props;
  const view = key === "codex" ? codex : (accounts.views[key] ?? "loading");
  const changing = props.signingIn === key || props.signingOut === key;
  if (view !== "loading" || changing || notices[key] === "keyUnconfirmed") return view;
  return last?.codexOf(key) ?? view;
}

/** Each provider's row, with the Codex accounts after Codex's own. */
function rowsOf(props: ProvidersSectionProps): ProviderRow[] {
  const { accounts } = props;
  const codex = viewOf(props, "codex");
  return PROVIDER_IDS.flatMap((id): ProviderRow[] => {
    const result = readOf(props, id);
    const provider = overviewOf(result, id);
    if (id !== "codex") {
      const waits = props.last === undefined && props.installations?.(id)?.refreshing;
      const phase = waits ? "checking" : phaseOf(result);
      return [{ id, version: provider.version, status: providerStatus(provider, phase) }];
    }
    const own = {
      id,
      version: loadedOf(codex)?.version ?? provider.version,
      status: codexStatus(codex),
      colour: accounts.list.length === 0 ? undefined : colourOf(accounts.own),
    };
    const added = accounts.list.map((account): ProviderRow => {
      const view = viewOf(props, account.id);
      return {
        id,
        account: { id: account.id, name: account.name },
        colour: colourOf(account),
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

function sharingHome(
  accounts: AccountsView,
  account: CodexAccount | undefined,
  view: CodexView,
  t: TFunction,
) {
  const aliases = typeof view === "string" ? [] : (view.defaultAliases ?? []);
  const sharing = accounts.list.filter((other) =>
    account === undefined
      ? aliases.includes(other.id)
      : account.home !== undefined && other.id !== account.id && other.home === account.home,
  );
  if (account && aliases.includes(account.id))
    sharing.unshift({ id: "codex", name: t("settings.providers.names.codex") });
  return sharing;
}

/** The agents besides Codex, with the model of the one in use. */
const choicesOf = (props: ProvidersSectionProps) => ({
  piModel: props.piModel,
  piEffort: props.piEffort,
  onPi: props.onPi,
  cliModel: props.cliModel,
  cliEffort: props.cliEffort,
  onCli: props.onCli,
  openCode: props.openCode,
  onOpenCode: props.onOpenCode,
});

/** The provider new applications start with, when it is not Codex. */
const otherInUse = ({ piModel, openCode, cliModel }: ProvidersSectionProps) =>
  piModel ? "pi" : openCode ? "opencode" : cliOf(cliModel);

const INSTALL_NOTICES: ReadonlySet<ProviderNotice | undefined> = new Set<ProviderNotice>([
  "installingHint",
  "installed",
  "installFailed",
  "installCancelled",
]);

/** The account's own notice, or what became of the install of Codex, which every account runs. */
function codexNotice(notices: ProvidersSectionProps["notices"], key: string) {
  const install = INSTALL_NOTICES.has(notices["codex"]) ? notices["codex"] : undefined;
  return notices[key] ?? install;
}

/** The actions that name the page's account, or null for the person's own Codex. */
const actionsOn = (actions: ProvidersActions, ref: string | null) => ({
  onSignIn: () => actions.onSignIn(ref),
  onSignInKey: (apiKey: string) => actions.onSignInKey(ref, apiKey),
  onColour: (colour: AccountColour | null) => actions.onColour(ref, colour),
  onShowDetails: (show: boolean) => actions.onShowDetails(ref, show),
  onUse: () => actions.onUse(ref),
});

/** The props of the Codex page of the person's own home, or of `account`. */
export function codexPageProps(
  props: ProvidersSectionProps,
  account: CodexAccount | undefined,
  t: TFunction,
  onStartAdd: () => void,
): CodexDetailProps {
  const { accounts, actions } = props;
  const key = account?.id ?? "codex";
  const ref = account?.id ?? null;
  const view = viewOf(props, key);
  const checked = account === undefined ? props.codex : accounts.views[account.id];
  const sharing = sharingHome(accounts, account, view, t);
  const inUse = accounts.list.find((candidate) => candidate.id === accounts.inUse);
  const provider = otherInUse(props);
  const busy =
    props.signingOut !== undefined
      ? "otherSignIn"
      : codexBusy(props.signingIn, key, props.installing.has("codex"));
  return {
    provider: overviewOf(readOf(props, "codex"), "codex"),
    codex: view,
    checking: checked === undefined || checked === "loading",
    savedPath: props.savedPath,
    savedModel: props.savedModel,
    savedEffort: props.savedEffort,
    savedSpeed: props.savedSpeed,
    busy,
    signInPage: busy === "signingIn" && props.signInPage === key,
    notice: props.signingOut === key ? "signingOut" : codexNotice(props.notices, key),
    place: {
      account,
      look: account ?? accounts.own,
      coloured: accounts.list.length > 0,
      sharing,
      holdsDefault: accounts.holder === undefined ? undefined : accounts.holder === account?.id,
      anyAccount: accounts.list.length > 0 || provider !== undefined,
      inUse: !provider && (inUse?.id ?? null) === ref,
      inUseName: provider
        ? providerName(t, provider)
        : (inUse?.name ?? t("settings.providers.ownCodex")),
    },
    actions: {
      ...actions,
      ...actionsOn(actions, ref),
      onInstall: () => actions.onInstall("codex"),
      onCancelInstall: () => actions.onCancelInstall("codex"),
      onGuide: () => actions.onGuide("codex"),
      onSignOut: () =>
        actions.onSignOut(
          ref,
          sharing.map((other) => other.id),
          typeof view === "string" ? undefined : view.defaultId,
        ),
      onRename: (name) => (ref === null ? undefined : actions.onRename(ref, name)),
      onRemove: (onBusy, held) => (ref === null ? undefined : actions.onRemove(ref, onBusy, held)),
      onStartAdd,
    },
  };
}

interface AddDialogProps {
  readonly section: ProvidersSectionProps;
  readonly onStartAdd: () => void;
  /** The heading of the account's page, which the dialog gives the focus as it closes. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly stage: AddStage;
  readonly step: AddStep;
  readonly setStage: (next: (current: AddStage) => AddStage) => void;
}

/**
 * Add account's dialog, over whichever Codex page shows, as T3 Code's over its settings. Once the
 * account is added the page shows it behind the dialog, and the dialog shows its sign-in.
 */
function AddDialog({ section, onStartAdd, headingRef, stage, step, setStage }: AddDialogProps) {
  const { t } = useTranslation();
  const { accounts, actions } = section;
  const { added } = stage;
  // Until the saved settings list the account, it is known by its id alone.
  const account =
    added === undefined
      ? undefined
      : (accounts.list.find((each) => each.id === added) ?? { id: added, name: "" });
  const page = account === undefined ? undefined : codexPageProps(section, account, t, onStartAdd);
  // A sign-in the person cancels ends the dialog, as T3 Code's `onSignInCancelled` does.
  const onCancelSignIn = () => {
    page?.actions.onCancelSignIn();
    setStage(shut);
  };
  return (
    <AddAccountDialog
      key={stage.round}
      open={step === "name" || step === "setup"}
      added={added !== undefined}
      onAdd={actions.onAddAccount}
      onAdded={(id) => setStage((current) => ({ ...current, added: id }))}
      onBrowseHome={actions.onBrowseHome}
      onClose={() => setStage(shut)}
      setup={
        page === undefined ? null : (
          <StatusRow props={{ ...page, actions: { ...page.actions, onCancelSignIn } }} />
        )
      }
      focusAfter={headingRef}
    />
  );
}

interface ToolDetailProps {
  readonly section: ProvidersSectionProps;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}

/** The page of the chosen provider, for every provider but Codex. */
function ToolDetail({ section, headingRef }: ToolDetailProps) {
  const { selected, actions, pickerState } = section;
  const installation = section.installations?.(selected);
  const read = readOf(section, selected);
  return (
    <ProviderDetail
      pickerState={pickerState && { ...pickerState, headingRef }}
      {...choicesOf(section)}
      provider={overviewOf(read, selected)}
      phase={phaseOf(read)}
      refreshing={!!installation?.refreshing}
      scanning={!!installation?.scanning}
      installing={section.installing.has(selected)}
      notice={section.notices[selected]}
      onInstall={() => actions.onInstall(selected)}
      onCancelInstall={() => actions.onCancelInstall(selected)}
      onGuide={() => actions.onGuide(selected)}
    />
  );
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
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onStartAdd = () => setStage(opened);
  const { read, codex, actions, failed } = props;
  const rows = rowsOf(props);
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
        selected={failed === undefined ? (account?.id ?? props.selected) : undefined}
        checked={checkedWords(t, checkedAtOf(read), props.now, locale)}
        checking={checking}
        onRefresh={actions.onRefresh}
      >
        {failed !== undefined ? (
          <p className="p-4 text-small text-ink-muted">
            {checking ? null : t("settings.providers.noneOpen")}
          </p>
        ) : props.selected === "codex" ? (
          <CodexDetail
            {...codexPageProps(props, account, t, onStartAdd)}
            headingRef={headingRef}
            pickerState={props.pickerState}
          />
        ) : (
          <ToolDetail section={props} headingRef={headingRef} />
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
    </>
  );
}
