import { type ProviderId, providerOfKey } from "../../shared/providers.ts";
import type { ToolCheck } from "../../shared/tool-calls.ts";
import type { CodexView, ProvidersRead } from "../settings/providers/provider-status.ts";
import type { ProviderNotice } from "../settings/providers/DetailParts.tsx";
import {
  type AccountsView,
  type ProvidersActions,
  ProvidersSection,
} from "../settings/providers/ProvidersSection.tsx";
import { failedInRoute, providerInRoute } from "../settings/providers/provider-route.ts";
import { useState } from "react";
import {
  ACCOUNTS,
  CODEX,
  CODEX_MISSING,
  CODEX_NO_ACCOUNT,
  CODEX_SIGNED_OUT,
  NO_PROVIDERS,
  PROVIDERS,
  STILL_ADDING,
} from "./data/providers.ts";
import { SETUPS, WITH_SETUPS } from "./data/setups.ts";
import { codexAtOwnPath, NO_FAULTS, OWN_FAULTS, providersAtOwnPath } from "./data/tool-setups.ts";
import { NOW } from "./data/time.ts";
import { usePreviewSetups } from "./preview-setups.ts";

interface Variant {
  readonly read: ProvidersRead;
  readonly codex: CodexView;
  readonly notice?: ProviderNotice;
  readonly installing?: boolean;
  readonly signingIn?: boolean;
  /** Whether Codex gave the sign-in its page, which the person can open again or copy. */
  readonly signInPage?: boolean;
  /** Whether Maya's other Codex accounts show, with Work running her applications. */
  readonly accounts?: boolean;
  /** Whether Maya's other account of Claude Code shows. */
  readonly setups?: boolean;
  /** Whether Work signs in while another page shows. */
  readonly workSigningIn?: boolean;
  /** Whether Maya saved a model and a reasoning level of her own for Codex. */
  readonly custom?: boolean;
  /** What is wrong with the settings Maya typed for the page's tool, or that nothing is. */
  readonly own?: ToolCheck;
}

const WITH_ACCOUNTS: Variant = { read: PROVIDERS, codex: CODEX, accounts: true };
const WITH_ALL: Variant = { ...WITH_ACCOUNTS, read: WITH_SETUPS, setups: true };
const ADDED = { setups: SETUPS, ownColours: { claude: "purple" } };

/** Each state of Providers, by the address after the provider, as "settings/claude/nothing". */
const VARIANTS: Readonly<Record<string, Variant>> = {
  "signed-out": { read: PROVIDERS, codex: CODEX_SIGNED_OUT },
  "signing-in": {
    read: PROVIDERS,
    codex: CODEX_SIGNED_OUT,
    signingIn: true,
    notice: "signingInHint",
  },
  "sign-in-page": {
    read: PROVIDERS,
    codex: CODEX_SIGNED_OUT,
    signingIn: true,
    signInPage: true,
    notice: "signingInHint",
  },
  "sign-in-not-opened": {
    read: PROVIDERS,
    codex: CODEX_SIGNED_OUT,
    signingIn: true,
    signInPage: true,
    notice: "signInPageNotOpened",
  },
  "no-account": { read: PROVIDERS, codex: CODEX_NO_ACCOUNT },
  "work-signing-in": { ...WITH_ACCOUNTS, workSigningIn: true },
  "changing-account": {
    read: PROVIDERS,
    codex: CODEX,
    signingIn: true,
    signInPage: true,
    notice: "signingInHint",
  },
  nothing: { read: NO_PROVIDERS, codex: CODEX_MISSING },
  installing: {
    read: NO_PROVIDERS,
    codex: CODEX_MISSING,
    installing: true,
    notice: "installingHint",
  },
  "install-failed": { read: NO_PROVIDERS, codex: CODEX_MISSING, notice: "installFailed" },
  checking: { read: "checking", codex: "loading" },
  failed: { read: "failed", codex: "failed" },
  accounts: WITH_ACCOUNTS,
  setups: WITH_ALL,
  custom: { read: PROVIDERS, codex: CODEX, custom: true },
  own: { read: PROVIDERS, codex: CODEX, own: NO_FAULTS },
  "own-empty": { read: PROVIDERS, codex: CODEX },
  "own-faults": { read: PROVIDERS, codex: CODEX, own: OWN_FAULTS },
};

const NO_ACCOUNTS: AccountsView = { list: [], inUse: null, views: {}, holder: null };

/** Work is signed in and runs Maya's applications. The account in her own folder is signed out. */
const MAYAS_ACCOUNTS: AccountsView = {
  list: ACCOUNTS,
  inUse: ACCOUNTS[0]?.id ?? null,
  holder: null,
  views: Object.fromEntries(
    ACCOUNTS.map((account, index) => [account.id, index === 0 ? CODEX : CODEX_SIGNED_OUT]),
  ),
};

/** The account whose sign-in runs: the page's own, Work's, or none. */
function signingInOf(variant: Variant, key: string): string | undefined {
  if (variant.signingIn === true) return key;
  return variant.workSigningIn === true ? ACCOUNTS[0]?.id : undefined;
}

const nothing = (): undefined => undefined;

const ACTIONS: ProvidersActions = {
  onRefresh: nothing,
  onInstall: nothing,
  onCancelInstall: nothing,
  onGuide: nothing,
  onSignIn: nothing,
  onSignOut: nothing,
  onSignInKey: nothing,
  onCancelSignIn: nothing,
  onOpenSignIn: nothing,
  onCopySignInLink: nothing,
  onPickModel: nothing,
  onPickEffort: nothing,
  onPickSpeed: nothing,
  onReset: nothing,
  onRename: nothing,
  onColour: nothing,
  onShowDetails: nothing,
  onUse: nothing,
  onRemove: nothing,
  // Adds nothing. It answers with the made-up account of the name typed, or the signed-out one.
  onAddAccount: (request) =>
    request.name === STILL_ADDING
      ? new Promise(nothing)
      : Promise.resolve({
          added: (ACCOUNTS.find((each) => each.name === request.name) ?? ACCOUNTS[1])?.id ?? "",
        }),
  onBrowseHome: () => Promise.resolve(undefined),
  onAddProvider: () => new Promise(nothing),
  onSetupLook: nothing,
  onRemoveSetup: nothing,
};

/** The state with the tool where the path that Maya typed for it says. */
const atOwnPath = (variant: Variant, id: ProviderId): Variant =>
  variant.own === undefined
    ? variant
    : {
        ...variant,
        read: providersAtOwnPath(id, variant.own),
        codex: codexAtOwnPath(id, variant.own),
      };

/** Providers on made-up data, for the address. A first run finds no provider. */
export function PreviewProviders({
  route,
  first,
}: {
  readonly route: string;
  readonly first: boolean;
}) {
  const { id, rest } = providerInRoute(route);
  const account = id === "codex" ? ACCOUNTS.find((each) => each.id === rest[0]) : undefined;
  const setup = SETUPS.find((each) => each.id === rest[0] && providerOfKey(each.id) === id);
  const named = rest[0] === undefined ? undefined : VARIANTS[rest[0]];
  const state: Variant =
    (setup !== undefined ? WITH_ALL : account === undefined ? named : WITH_ACCOUNTS) ??
    (first ? { read: NO_PROVIDERS, codex: CODEX_MISSING } : { read: PROVIDERS, codex: CODEX });
  const variant = atOwnPath(state, id);
  const key = account?.id ?? setup?.id ?? id;
  const notices: Partial<Record<string, ProviderNotice>> =
    variant.notice === undefined ? {} : { [key]: variant.notice };
  // Sign in starts a sign-in that never ends, which Cancel sign-in ends.
  const [pressed, setPressed] = useState<string | undefined>(undefined);
  const [signedOut, setSignedOut] = useState<string>();
  const accounts = variant.accounts === true ? MAYAS_ACCOUNTS : NO_ACCOUNTS;
  const setups = usePreviewSetups(id, variant.own);
  const actions: ProvidersActions = {
    ...ACTIONS,
    onSignOut: (ref) => setSignedOut(ref ?? "codex"),
    onSignIn: (signing) => setPressed(signing ?? "codex"),
    onSignInKey: (signing) => setPressed(signing ?? "codex"),
    onCancelSignIn: () => setPressed(undefined),
  };
  return (
    <ProvidersSection
      read={variant.read}
      now={NOW}
      selected={id}
      failed={failedInRoute(route)}
      selectedAccount={account?.id ?? setup?.id}
      added={variant.setups === true ? ADDED : undefined}
      codex={signedOut === "codex" ? CODEX_SIGNED_OUT : variant.codex}
      signingOut={undefined}
      accounts={
        signedOut === undefined
          ? accounts
          : { ...accounts, views: { ...accounts.views, [signedOut]: CODEX_SIGNED_OUT } }
      }
      setups={setups}
      savedModel={variant.custom === true ? "gpt-6.2-astra" : ""}
      savedEffort={variant.custom === true ? "high" : ""}
      savedSpeed=""
      signingIn={pressed ?? signingInOf(variant, key)}
      signInPage={variant.signInPage === true ? key : undefined}
      installing={new Set(variant.installing === true ? [id] : [])}
      notices={notices}
      actions={actions}
    />
  );
}
