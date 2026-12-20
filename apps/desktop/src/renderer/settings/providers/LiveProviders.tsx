import { useCallback, useEffect, useRef, useState } from "react";
import type { ProviderId, ProviderInstallResult } from "../../../shared/providers.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { CodexSignInResult } from "../../../shared/settings-info.ts";
import { nextElapsedRead } from "../../format.ts";
import { latestReads } from "../../latest.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { CodexView } from "./provider-status.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import { checkedAtOf, type ProvidersRead, ProvidersSection } from "./ProvidersSection.tsx";
import { ResetFocus } from "./reset-focus.ts";
import { currentNotices, useInstallations } from "./use-installations.ts";
import { useSignOut } from "./use-sign-out.ts";
import { signInProgress } from "./sign-in-progress.ts";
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
  const [generation, startScan] = useState(0);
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
    startScan((last) => last + 1);
    setRead("checking");
    void readers.current.providers.read(readProviders);
  }, []);
  const checkCodex = useCallback(() => {
    setCodex("loading");
    void readers.current.codex.read(() => readCodex(null));
  }, []);
  const show = useCallback((view: CodexView) => {
    void readers.current.codex.read(() => Promise.resolve(view));
  }, []);
  return { read, generation, codex, setCodex: show, checkProviders, checkCodex };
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
  checkCancelled: "signInCancelled",
  failed: "signInFailed",
  homeChanged: "signInHomeChanged",
};

/** Shows a Codex check on its row: the person's own Codex, or an account's. */
type ShowCodex = (account: string | null, view: CodexView) => void;

interface SignInAnswer {
  readonly view?: CodexView;
  readonly notice: ProviderNotice;
}

// Closing Settings leaves the sign-in running. No key or browser address belongs here.
interface PendingSignIn {
  readonly account: string | null;
  readonly answer: Promise<SignInAnswer>;
  readonly progress: ReturnType<typeof signInProgress>;
}
let pending: PendingSignIn | undefined;

// Codex can save the key before it replies. A fresh check tells us the billing method,
// but cannot tell one key from another.
function interruptedKeyNotice(view: CodexView, outcome: "failed" | "cancelled"): ProviderNotice {
  if (view === "failed" || view === "loading") return "keyUnconfirmed";
  if (view.state === "homeChanged") return "keyUnconfirmed";
  if (view.accountKind === "chatgpt") return SIGN_IN_NOTICES[outcome];
  if (view.accountKind === "apiKey" || view.state === "error") return "keyUnconfirmed";
  if (view.state !== "ready" && view.state !== "signedOut") return "signInFailed";
  return SIGN_IN_NOTICES[outcome];
}

async function signIn(
  account: string | null,
  method: "chatgpt" | "apiKey",
  asked: Promise<CodexSignInResult>,
  defaultId: string | undefined,
): Promise<SignInAnswer> {
  // If IPC loses the reply, we cannot rule out a saved key.
  const result = await asked.catch((): CodexSignInResult =>
    method === "apiKey" ? { kind: "failed", keyMayBill: true } : { kind: "failed" },
  );
  const notice = SIGN_IN_NOTICES[result.kind];
  // Cancelling a folder check leaves no key to look for on disk.
  if ("overview" in result) {
    if (result.kind === "homeChanged" && result.keyMayBill)
      return { view: result.overview, notice: "keyUnconfirmed" };
    return { view: result.overview, notice };
  }
  if (method === "apiKey") {
    const view = await readCodex(account);
    // Cancelling a retry cannot settle which key an earlier attempt saved.
    if (!result.keyMayBill && (typeof view === "string" || view.accountKind !== "apiKey"))
      return { view, notice };
    // A different folder cannot tell us whether Codex saved a key in the first one.
    if (
      account === null &&
      defaultId &&
      typeof view !== "string" &&
      view.defaultId !== defaultId &&
      view.accountKind !== "apiKey"
    )
      return { view, notice: "keyMayBill" };
    return { view, notice: interruptedKeyNotice(view, result.kind) };
  }
  return result.kind === "failed" ? { view: await readCodex(account), notice } : { notice };
}

/** Opening the running sign-in's page again, or copying its link. */
function useSignInLink(active: PendingSignIn | undefined) {
  const onOpenSignIn = useCallback(
    () => void active?.progress.request(window.applycalm.openCodexSignIn(), "notOpened"),
    [active],
  );
  const onCopySignInLink = useCallback(
    () => void active?.progress.request(window.applycalm.copyCodexSignInLink(), "notCopied"),
    [active],
  );
  return { onOpenSignIn, onCopySignInLink };
}

/** Both sign-in methods share the same Cancel action across accounts. */
function useSignIn(show: ShowCodex, notify: Notify, defaultId: string | undefined) {
  const [active, setActive] = useState(() => pending);
  const signingIn = active === undefined ? undefined : (active.account ?? "codex");
  const [signInPage, setSignInPage] = useState<string | undefined>(undefined);
  // A sign-in main cancelled for a newer one ends after that one starts, and leaves it shown.
  const [turns] = useState(signInTurns);
  useEffect(() => {
    if (active === undefined || signingIn === undefined) return undefined;
    const turn = turns.begin(signingIn);
    const stop = active.progress.watch((notice, hasPage) => {
      setSignInPage(hasPage ? signingIn : undefined);
      notify(signingIn, notice);
    });
    const finish = async () => {
      const { view, notice } = await active.answer;
      if (!turn.end()) return;
      if (view !== undefined) show(active.account, view);
      active.progress.finish(notice);
      setActive(undefined);
    };
    void finish();
    return () => {
      stop();
      turn.end();
    };
  }, [active, signingIn, turns, show, notify]);
  const begin = useCallback(
    (account: string | null, apiKey?: string) => {
      const method = apiKey === undefined ? "chatgpt" : "apiKey";
      const id = account === null ? defaultId : undefined;
      const asked =
        apiKey === undefined
          ? window.applycalm.signInCodex(account, id)
          : window.applycalm.signInCodexKey(account, apiKey, id);
      const progress = signInProgress(account, method);
      const stop = window.applycalm.onCodexSignInPage(progress.page);
      const next = { account, answer: signIn(account, method, asked, id), progress };
      pending = next;
      void next.answer.finally(() => {
        stop();
        if (pending === next) pending = undefined;
      });
      setActive(next);
      setSignInPage(undefined);
      notify(account ?? "codex", method === "apiKey" ? "signingInKeyHint" : "signingInHint");
    },
    [notify, defaultId],
  );
  const onSignIn = useCallback((account: string | null) => begin(account), [begin]);
  const onSignInKey = begin;
  const links = useSignInLink(active);
  // A cancelled sign-in's page is of no more use, though Codex may take a while to stop.
  const onCancelSignIn = useCallback(() => {
    if (active === undefined || pending !== active) return;
    active.progress.closePage();
    void window.applycalm.cancelCodexSignIn();
  }, [active]);
  return { signingIn, signInPage, actions: { onSignIn, onSignInKey, onCancelSignIn, ...links } };
}

async function browse(state: SettingsState): Promise<void> {
  const picked = await window.applycalm.chooseCodexBinary();
  if (picked.kind === "chosen") state.choose({ codexPath: picked.path });
}

interface LiveProvidersProps {
  readonly visible: boolean;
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
  const { setCodex, checkCodex, checkProviders } = checks;
  const { show: showAccount, checkAll, recheck, known } = accountViews;
  const { holder } = known;
  return useCallback<ShowCodex>(
    (account, view) => {
      // A named home can also be the person's default, whose path the page never sees.
      const unconfirmed =
        view === "failed" || view === "loading" || (view.state === "error" && !view.signedIn);
      if (account === null) setCodex(view);
      else showAccount(account, view);
      // Every account runs the same Codex, so a Codex that went is gone for each of them, and from
      // where Settings last found it.
      if (typeof view !== "string" && view.state === "missing") {
        checkProviders();
        if (account !== null) checkCodex();
        recheck(list.flatMap((item) => (item.id === account ? [] : [item.id])));
        return;
      }
      if (account === null) {
        // So can the home of an account ApplyCalm made, whose folder then holds the default one.
        if (holder === null && !list.some((item) => item.home !== undefined)) return;
        checkAll();
        if (unconfirmed) checkCodex();
        return;
      }
      const home = list.find((item) => item.id === account)?.home;
      if (home === undefined && holder !== account) return;
      checkCodex();
      // Codex may have saved the key before the check failed. Read each account afresh.
      if (unconfirmed) {
        checkAll();
        return;
      }
      // Each account that shares the Codex folder has a folder of its own here, so it checks again.
      const aliases = typeof view === "string" ? [] : (view.defaultAliases ?? []);
      const sharing = list.filter((item) =>
        home === undefined ? aliases.includes(item.id) : item.home === home,
      );
      recheck(sharing.flatMap((item) => (item.id === account ? [] : [item.id])));
    },
    [setCodex, checkCodex, checkProviders, showAccount, checkAll, recheck, list, holder],
  );
}

function useProviderNotices(checks: Checks, visible: boolean) {
  const { installations, others } = useInstallations(checks.read, visible, checks.generation);
  const [notices, setNotices] = useState<Partial<Record<string, ProviderNotice>>>({});
  const kept = currentNotices(notices, others);
  if (kept !== notices) setNotices(kept);
  const notify = useCallback<Notify>((key, notice) => {
    setNotices((current) => ({ ...current, [key]: notice }));
  }, []);
  return { installations, notices, setNotices, notify };
}

function CheckedProviders({ state, selected, selectedAccount, visible }: LiveProvidersProps) {
  const { settings } = state;
  const list = settings.codexAccounts ?? NO_ACCOUNTS;
  const checks = useChecks();
  const accountViews = useAccountViews(list.map((account) => account.id));
  const { installations, notices, setNotices, notify } = useProviderNotices(checks, visible);
  const show = useSignInOverview(list, checks, accountViews);
  const installs = useInstall(checks, notify);
  const defaultId = typeof checks.codex === "string" ? undefined : checks.codex.defaultId;
  const signIns = useSignIn(show, notify, defaultId);
  const { onSignOut, signingOut } = useSignOut(show, setNotices);
  const accountActions = useAccountActions(state, signIns.actions.onSignIn, checks.checkCodex);
  const notice = notices["codex"];
  const checking = notice === "signInChecking" || notice === "signInCancelling";
  return (
    <ProvidersSection
      read={checks.read}
      installations={installations}
      now={useCheckedNow(checks.read)}
      selected={selected}
      selectedAccount={selectedAccount}
      codex={checking ? "loading" : checks.codex}
      accounts={{ list, inUse: settings.codexAccount ?? null, ...accountViews.known }}
      pickerState={state}
      piModel={settings.piModel}
      piEffort={settings.piEffort}
      onPi={(piModel, piEffort) => state.choose({ piModel, ...(piEffort ? { piEffort } : {}) })}
      openCode={settings.openCode}
      onOpenCode={(openCode) => state.choose({ openCode })}
      savedPath={settings.codexPath ?? ""}
      savedModel={settings.codexModel ?? ""}
      savedEffort={settings.codexEffort ?? ""}
      savedSpeed={settings.codexServiceTier ?? ""}
      signingIn={signIns.signingIn}
      signingOut={signingOut}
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
        ...signIns.actions,
        onSignOut,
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
 * A saved Codex path or model starts the checks again, since both change what Codex answers.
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
