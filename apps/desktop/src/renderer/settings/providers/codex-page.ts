// What the page of the person's own Codex, or of an account added to it, shows and can do.
import type { TFunction } from "i18next";
import type { AccountColour } from "../../../shared/account-look.ts";
import type { ProviderId, ToolKey } from "../../../shared/providers.ts";
import { cliOf, type CodexAccount } from "../../../shared/settings.ts";
import { heldBy } from "../../../shared/tool-setup.ts";
import type { CodexBusy, CodexDetailProps } from "./CodexDetail.tsx";
import type { ProviderNotice } from "./DetailParts.tsx";
import { addedOf, codexState, readOf } from "./provider-rows.ts";
import { type CodexView, overviewOf } from "./provider-status.ts";
import { providerName } from "./provider-words.ts";
import type { AccountsView, ProvidersActions, ProvidersSectionProps } from "./ProvidersSection.tsx";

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

type InUse = Pick<ProvidersSectionProps, "piModel" | "openCode" | "cliModel" | "added">;

/** The provider new applications start with, when it is not Codex. */
const otherInUse = ({ piModel, openCode, cliModel }: InUse): ProviderId | undefined =>
  piModel ? "pi" : openCode ? "opencode" : cliOf(cliModel);

/** The setup of `provider` that Settings runs, or undefined for the provider's own. */
export const setupInUse = (props: InUse, provider: ProviderId) =>
  addedOf(props, provider).find(({ id }) => id === props.added?.agentSetup);

/**
 * Whether new applications start with a model of the page `key`, while they start with Codex. An
 * account with no fields of its own starts with Codex's.
 */
export function modelsInUse({ list, inUse }: Pick<AccountsView, "list" | "inUse">, key: ToolKey) {
  const used = list.find(({ id }) => id === inUse)?.id ?? "codex";
  return used === key || heldBy({ codexAccounts: list }, used) === key;
}

function otherName(props: InUse, provider: ProviderId, t: TFunction): string {
  const setup = setupInUse(props, provider);
  const name = providerName(t, provider);
  return setup === undefined
    ? name
    : t("settings.providers.accountTitle", { provider: name, name: setup.name });
}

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
  const { view } = codexState(props, key);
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
    setups: props.setups,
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
      modelsInUse: !provider && modelsInUse(accounts, key),
      inUseName: provider
        ? otherName(props, provider, t)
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
