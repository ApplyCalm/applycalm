import { useCallback, useEffect, useRef, useState } from "react";
import type { ProviderId, ProviderInstallResult } from "../../../shared/providers.ts";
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

// The window owns the installs. Settings can close and reopen before a script gets its turn.
const pendingInstalls = new Map<ProviderId, Promise<ProviderNotice>>();

async function install(id: ProviderId): Promise<ProviderNotice> {
  try {
    const result = await window.applycalm.installProvider(id);
    return INSTALL_NOTICES[result.kind];
  } catch {
    return "installFailed";
  }
}

function visibleNotices(
  notices: Partial<Record<string, ProviderNotice>>,
  installing: ReadonlySet<ProviderId>,
) {
  const visible = { ...notices };
  for (const id of installing) visible[id] = "installingHint";
  return visible;
}

/** Install, through the vendor's own script, its Cancel, and the vendor's guide. */
function useInstall(checks: Checks, notify: Notify) {
  const [runs, setRuns] = useState(() => new Map(pendingInstalls));
  const [handled] = useState(() => new WeakSet<Promise<ProviderNotice>>());
  const { checkProviders, checkCodex } = checks;
  useEffect(() => {
    let listening = true;
    for (const [id, answer] of runs) {
      const finish = async () => {
        const notice = await answer;
        // Two renders can observe the same reply before React removes its row from runs.
        if (!listening || handled.has(answer)) return;
        handled.add(answer);
        notify(id, notice);
        setRuns((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
        checkProviders();
        if (id === "codex") checkCodex();
      };
      void finish();
    }
    return () => {
      listening = false;
    };
  }, [runs, handled, checkProviders, checkCodex, notify]);
  const onInstall = useCallback((id: ProviderId) => {
    if (pendingInstalls.has(id)) return;
    const answer = install(id);
    pendingInstalls.set(id, answer);
    void answer.finally(() => pendingInstalls.delete(id));
    setRuns((current) => new Map(current).set(id, answer));
  }, []);
  // The install's own answer says it was cancelled, and ends its Installing.
  const onCancelInstall = useCallback(
    (id: ProviderId) => void window.applycalm.cancelProviderInstall(id),
    [],
  );
  const onGuide = useCallback((id: ProviderId) => void window.applycalm.openProviderGuide(id), []);
  return { installing: new Set(runs.keys()), onInstall, onCancelInstall, onGuide };
}

const SIGN_IN_NOTICES: Record<CodexSignInResult["kind"], ProviderNotice> = {
  signedIn: "signedInDone",
  cancelled: "signInCancelled",
  failed: "signInFailed",
  homeChanged: "signInHomeChanged",
};

/** Shows a Codex check on its row: the person's own Codex, or an account's. */
type ShowCodex = (account: string | null, view: CodexView) => void;

async function signIn(account: string | null, show: ShowCodex, notify: Notify): Promise<void> {
  const key = account ?? "codex";
  notify(key, "signingInHint");
  try {
    const result = await window.applycalm.signInCodex(account);
    if (result.kind === "signedIn" || result.kind === "homeChanged") show(account, result.overview);
    notify(key, SIGN_IN_NOTICES[result.kind]);
  } catch {
    notify(key, "signInFailed");
  }
}

// A sign-in that ended has no page left. Its own end says how it ended.
const LINK_NOTICES: Record<Exclude<CodexSignInLinkResult, "ended">, ProviderNotice> = {
  opened: "signingInHint",
  notOpened: "signInPageNotOpened",
  copied: "signInLinkCopied",
  notCopied: "signInLinkNotCopied",
};

/** Codex's own sign-in, in the person's browser, in the home of the Codex it signs in to. */
function useSignIn(show: ShowCodex, notify: Notify) {
  const [signingIn, setSigningIn] = useState<string | undefined>(undefined);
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
  const onSignIn = useCallback(
    (account: string | null) => {
      const key = account ?? "codex";
      const turn = turns.begin(key);
      setSigningIn(key);
      setSignInPage(undefined);
      void signIn(account, show, notify).finally(() => {
        if (!turn.end()) return;
        setSigningIn(undefined);
        setSignInPage(undefined);
      });
    },
    [turns, show, notify],
  );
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
    [turns, notify],
  );
  const onOpenSignIn = useCallback(
    () => void answer(window.applycalm.openCodexSignIn(), "notOpened"),
    [answer],
  );
  const onCopySignInLink = useCallback(
    () => void answer(window.applycalm.copyCodexSignInLink(), "notCopied"),
    [answer],
  );
  // A cancelled sign-in's page is of no more use, though Codex may take a while to stop.
  const onCancelSignIn = useCallback(() => {
    setSignInPage(undefined);
    void window.applycalm.cancelCodexSignIn();
  }, []);
  return { signingIn, signInPage, onSignIn, onCancelSignIn, onOpenSignIn, onCopySignInLink };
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
  const { setCodex } = checks;
  const showAccount = accountViews.show;
  const show = useCallback<ShowCodex>(
    (account, view) => (account === null ? setCodex(view) : showAccount(account, view)),
    [setCodex, showAccount],
  );
  const installs = useInstall(checks, notify);
  const signIns = useSignIn(show, notify);
  const accountActions = useAccountActions(state, signIns.onSignIn);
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
      notices={visibleNotices(notices, installs.installing)}
      actions={{
        onRefresh: () => {
          checks.checkProviders();
          checks.checkCodex();
          accountViews.checkAll();
        },
        onInstall: installs.onInstall,
        onCancelInstall: installs.onCancelInstall,
        onGuide: installs.onGuide,
        onSignIn: signIns.onSignIn,
        onCancelSignIn: signIns.onCancelSignIn,
        onOpenSignIn: signIns.onOpenSignIn,
        onCopySignInLink: signIns.onCopySignInLink,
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
