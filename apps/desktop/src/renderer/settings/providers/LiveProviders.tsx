import { useCallback, useEffect, useRef, useState } from "react";
import type { ProviderId, ProviderInstallResult } from "../../../shared/providers.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { CodexSignInLinkResult, CodexSignInResult } from "../../../shared/settings-info.ts";
import { nextElapsedRead } from "../../format.ts";
import { latestReads } from "../../latest.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { CodexView } from "./provider-status.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import { checkedAtOf, type ProvidersRead, ProvidersSection } from "./ProvidersSection.tsx";
import { ResetFocus } from "./reset-focus.ts";
import { signInTurns } from "./sign-in-turns.ts";
import { readCodex, useAccountActions, useAccountViews } from "./use-codex-accounts.ts";

/** Tells the row `key`, a provider's id or a Codex account's, what it last did. */
type Notify = (key: string, notice: ProviderNotice) => void;

async function readProviders(): Promise<ProvidersRead> {
  try {
    return await window.applycalm.getProviders();
  } catch {
    return "failed";
  }
}

/** The providers' check and Codex's own, each keeping its latest answer only. */
function useChecks() {
  const [read, setRead] = useState<ProvidersRead>("checking");
  const [codex, setCodex] = useState<CodexView>("loading");
  const readers = useRef({ providers: latestReads(setRead), codex: latestReads(setCodex) });
  // Each run of the effect reads with readers of its own, since a stopped reader keeps nothing.
  useEffect(() => {
    const mine = { providers: latestReads(setRead), codex: latestReads(setCodex) };
    readers.current = mine;
    void mine.providers.read(readProviders);
    void mine.codex.read(() => readCodex(null));
    return () => {
      mine.providers.stop();
      mine.codex.stop();
    };
  }, []);
  const checkProviders = useCallback(() => {
    setRead("checking");
    void readers.current.providers.read(readProviders);
  }, []);
  const checkCodex = useCallback(() => {
    setCodex("loading");
    void readers.current.codex.read(() => readCodex(null));
  }, []);
  return { read, codex, setCodex, checkProviders, checkCodex };
}

type Checks = ReturnType<typeof useChecks>;

/**
 * The time, read again each time the words for how long ago the check answered would change, as
 * T3 Code's "Checked 5m ago" does, and at least once a minute. A newer check than the time read
 * counts as made just now, so its first wait is a whole minute from when it answered.
 */
function useCheckedNow(read: ProvidersRead): Date {
  const [now, setNow] = useState(() => new Date());
  const at = checkedAtOf(read)?.getTime();
  useEffect(() => {
    if (at === undefined) return undefined;
    const timer = setTimeout(() => setNow(new Date()), nextElapsedRead(new Date(at), now));
    return () => clearTimeout(timer);
  }, [at, now]);
  return now;
}

const INSTALL_NOTICES: Record<ProviderInstallResult["kind"], ProviderNotice> = {
  installed: "installed",
  cancelled: "installCancelled",
  failed: "installFailed",
};

async function install(id: ProviderId, notify: Notify): Promise<void> {
  notify(id, "installingHint");
  try {
    const result = await window.applycalm.installProvider(id);
    notify(id, INSTALL_NOTICES[result.kind]);
  } catch {
    notify(id, "installFailed");
  }
}

/** Install, through the vendor's own script, its Cancel, and the vendor's guide. */
function useInstall(checks: Checks, notify: Notify) {
  const [installing, setInstalling] = useState<ReadonlySet<ProviderId>>(new Set());
  const { checkProviders, checkCodex } = checks;
  const onInstall = useCallback(
    (id: ProviderId) => {
      setInstalling((current) => new Set([...current, id]));
      void install(id, notify).finally(() => {
        setInstalling((current) => new Set([...current].filter((other) => other !== id)));
        checkProviders();
        if (id === "codex") checkCodex();
      });
    },
    [checkProviders, checkCodex, notify],
  );
  // The install's own answer says it was cancelled, and ends its Installing.
  const onCancelInstall = useCallback(
    (id: ProviderId) => void window.applycalm.cancelProviderInstall(id),
    [],
  );
  const onGuide = useCallback((id: ProviderId) => void window.applycalm.openProviderGuide(id), []);
  return { installing, onInstall, onCancelInstall, onGuide };
}

const SIGN_IN_NOTICES: Record<CodexSignInResult["kind"], ProviderNotice> = {
  signedIn: "signedInDone",
  cancelled: "signInCancelled",
  failed: "signInFailed",
  homeChanged: "signInHomeChanged",
};

/** Shows a Codex check on its row: the person's own Codex, or an account's. */
type ShowCodex = (account: string | null, view: CodexView) => void;

interface SignInAnswer {
  readonly view?: CodexView;
  readonly notice: ProviderNotice;
}

// Settings can close while Codex saves the account. Keep only the pending reply across openings.
interface PendingSignIn {
  readonly account: string | null;
  readonly answer: Promise<SignInAnswer>;
}
let pending: PendingSignIn | undefined;

// Codex can save the key before it replies. A fresh check tells us the billing method,
// but cannot tell one key from another.
function interruptedKeyNotice(view: CodexView, outcome: "failed" | "cancelled"): ProviderNotice {
  if (view === "failed" || view === "loading") return "keyUnconfirmed";
  if (view.state === "homeChanged") return "signInHomeChanged";
  if (view.accountKind === "chatgpt") return SIGN_IN_NOTICES[outcome];
  if (view.accountKind === "apiKey" || view.state === "error") return "keyUnconfirmed";
  if (view.state !== "ready" && view.state !== "signedOut") return "signInFailed";
  return SIGN_IN_NOTICES[outcome];
}

async function signIn(
  account: string | null,
  method: "chatgpt" | "apiKey",
  asked: Promise<CodexSignInResult>,
): Promise<SignInAnswer> {
  const result = await asked.catch((): CodexSignInResult => ({ kind: "failed" }));
  const notice = SIGN_IN_NOTICES[result.kind];
  if (result.kind === "signedIn" || result.kind === "homeChanged") {
    return { view: result.overview, notice };
  }
  if (method === "apiKey") {
    const view = await readCodex(account);
    return { view, notice: interruptedKeyNotice(view, result.kind) };
  }
  return result.kind === "failed" ? { view: await readCodex(account), notice } : { notice };
}

// A sign-in that ended has no page left. Its own end says how it ended.
const LINK_NOTICES: Record<Exclude<CodexSignInLinkResult, "ended">, ProviderNotice> = {
  opened: "signingInHint",
  notOpened: "signInPageNotOpened",
  copied: "signInLinkCopied",
  notCopied: "signInLinkNotCopied",
};

/** Opening the running sign-in's page again, or copying its link. */
function useSignInLink(
  turns: ReturnType<typeof signInTurns>,
  notify: Notify,
  setSignInPage: (page: string | undefined) => void,
) {
  // Only the person's latest press answers, on the sign-in it was made in.
  const answer = useCallback(
    async (asked: Promise<CodexSignInLinkResult>, failed: "notOpened" | "notCopied") => {
      const heard = turns.press();
      const result = await asked.catch(() => failed);
      const key = heard();
      if (key === undefined) return;
      if (result === "ended") setSignInPage(undefined);
      else notify(key, LINK_NOTICES[result]);
    },
    [turns, notify, setSignInPage],
  );
  const onOpenSignIn = useCallback(
    () => void answer(window.applycalm.openCodexSignIn(), "notOpened"),
    [answer],
  );
  const onCopySignInLink = useCallback(
    () => void answer(window.applycalm.copyCodexSignInLink(), "notCopied"),
    [answer],
  );
  return { onOpenSignIn, onCopySignInLink };
}

/** Both sign-in methods share the same Cancel action across accounts. */
function useSignIn(show: ShowCodex, notify: Notify) {
  const [active, setActive] = useState(() => pending);
  const signingIn = active === undefined ? undefined : (active.account ?? "codex");
  const [signInPage, setSignInPage] = useState<string | undefined>(undefined);
  // A sign-in main cancelled for a newer one ends after that one starts, and leaves it shown.
  const [turns] = useState(signInTurns);
  useEffect(
    () =>
      window.applycalm.onCodexSignInPage((page) => {
        const key = page.account ?? "codex";
        if (key !== turns.running()) return;
        setSignInPage(key);
        notify(key, page.opened ? "signingInHint" : "signInPageNotOpened");
      }),
    [turns, notify],
  );
  useEffect(() => {
    if (active === undefined || signingIn === undefined) return undefined;
    const turn = turns.begin(signingIn);
    const finish = async () => {
      const { view, notice } = await active.answer;
      if (!turn.end()) return;
      if (view !== undefined) show(active.account, view);
      notify(signingIn, notice);
      setActive(undefined);
      setSignInPage(undefined);
    };
    void finish();
    return () => {
      turn.end();
    };
  }, [active, signingIn, turns, show, notify]);
  const begin = useCallback(
    (account: string | null, method: "chatgpt" | "apiKey", asked: Promise<CodexSignInResult>) => {
      const next = { account, answer: signIn(account, method, asked) };
      pending = next;
      void next.answer.finally(() => {
        if (pending === next) pending = undefined;
      });
      setActive(next);
      setSignInPage(undefined);
      notify(account ?? "codex", method === "apiKey" ? "signingInKeyHint" : "signingInHint");
    },
    [notify],
  );
  const onSignIn = useCallback(
    (account: string | null) => begin(account, "chatgpt", window.applycalm.signInCodex(account)),
    [begin],
  );
  const onSignInKey = useCallback(
    (account: string | null, apiKey: string) =>
      begin(account, "apiKey", window.applycalm.signInCodexKey(account, apiKey)),
    [begin],
  );
  const links = useSignInLink(turns, notify, setSignInPage);
  // A cancelled sign-in's page is of no more use, though Codex may take a while to stop.
  const onCancelSignIn = useCallback(() => {
    setSignInPage(undefined);
    void window.applycalm.cancelCodexSignIn();
  }, []);
  return { signingIn, signInPage, actions: { onSignIn, onSignInKey, onCancelSignIn, ...links } };
}

async function browse(state: SettingsState): Promise<void> {
  const picked = await window.applycalm.chooseCodexBinary();
  if (picked.kind === "chosen") state.choose({ codexPath: picked.path });
}

interface LiveProvidersProps {
  readonly state: SettingsState;
  readonly selected: ProviderId;
  /** The Codex account the address names, if any. */
  readonly selectedAccount: string | undefined;
}

const NO_ACCOUNTS: readonly [] = [];
/** An empty value takes a saved setting away, so Codex's own default applies. */
const CODEX_DEFAULTS = { codexPath: "", codexModel: "", codexEffort: "", codexServiceTier: "" };

function useSignInOverview(
  list: readonly CodexAccount[],
  checks: Checks,
  accountViews: ReturnType<typeof useAccountViews>,
) {
  const { setCodex, checkCodex } = checks;
  const { show: showAccount, checkAll } = accountViews;
  return useCallback<ShowCodex>(
    (account, view) => {
      // A named home can also be the person's default, whose path the page never sees.
      const unconfirmed =
        view === "failed" || view === "loading" || (view.state === "error" && !view.signedIn);
      if (account === null) {
        setCodex(view);
        if (!list.some((item) => item.home !== undefined)) return;
        checkAll();
        if (unconfirmed) checkCodex();
        return;
      }
      showAccount(account, view);
      const home = list.find((item) => item.id === account)?.home;
      if (home === undefined) return;
      checkCodex();
      // Codex may have saved the key before the check failed. Read each account afresh.
      if (unconfirmed) {
        checkAll();
        return;
      }
      for (const item of list) {
        if (item.id !== account && item.home === home) showAccount(item.id, view);
      }
    },
    [setCodex, checkCodex, showAccount, checkAll, list],
  );
}

function CheckedProviders({ state, selected, selectedAccount }: LiveProvidersProps) {
  const { settings } = state;
  const savedPath = settings.codexPath ?? "";
  const list = settings.codexAccounts ?? NO_ACCOUNTS;
  const checks = useChecks();
  const now = useCheckedNow(checks.read);
  const accountViews = useAccountViews(list.map((account) => account.id));
  const [notices, setNotices] = useState<Partial<Record<string, ProviderNotice>>>({});
  const notify = useCallback<Notify>((key, notice) => {
    setNotices((current) => ({ ...current, [key]: notice }));
  }, []);
  const show = useSignInOverview(list, checks, accountViews);
  const installs = useInstall(checks, notify);
  const signIns = useSignIn(show, notify);
  const accountActions = useAccountActions(state, signIns.actions.onSignIn);
  return (
    <ProvidersSection
      read={checks.read}
      now={now}
      selected={selected}
      selectedAccount={selectedAccount}
      codex={checks.codex}
      accounts={{ list, inUse: settings.codexAccount ?? null, views: accountViews.views }}
      savedPath={savedPath}
      savedModel={settings.codexModel ?? ""}
      savedEffort={settings.codexEffort ?? ""}
      savedSpeed={settings.codexServiceTier ?? ""}
      signingIn={signIns.signingIn}
      signInPage={signIns.signInPage}
      installing={installs.installing}
      notices={notices}
      actions={{
        onRefresh: () => {
          checks.checkProviders();
          checks.checkCodex();
          accountViews.checkAll();
        },
        onInstall: installs.onInstall,
        onCancelInstall: installs.onCancelInstall,
        onGuide: installs.onGuide,
        ...signIns.actions,
        onPickModel: (model) => state.choose({ codexModel: model }),
        onPickEffort: (codexEffort) => state.choose({ codexEffort }),
        onPickSpeed: (codexServiceTier) => state.choose({ codexServiceTier }),
        onSavePath: (codexPath) => state.choose({ codexPath }),
        onBrowse: () => void browse(state),
        onReset: () => state.choose(CODEX_DEFAULTS),
        ...accountActions,
      }}
    />
  );
}

/**
 * Settings' Providers on the person's own computer. A saved Codex path or model starts the checks
 * again, since both change what Codex answers.
 */
export function LiveProviders(props: LiveProvidersProps) {
  const { codexPath, codexModel } = props.state.settings;
  const afterReset = useRef(false);
  return (
    <ResetFocus.Provider value={afterReset}>
      <CheckedProviders key={`${codexPath ?? ""}\0${codexModel ?? ""}`} {...props} />
    </ResetFocus.Provider>
  );
}
