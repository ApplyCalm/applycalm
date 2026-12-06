import { useCallback, useEffect, useRef, useState } from "react";
import type { ProviderId } from "../../../shared/providers.ts";
import type { CodexSignInResult } from "../../../shared/settings-info.ts";
import { latestReads } from "../../latest.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { CodexView } from "./provider-status.ts";
import type { ProviderNotice } from "./ProviderDetail.tsx";
import { type ProvidersRead, ProvidersSection } from "./ProvidersSection.tsx";

type Notify = (id: ProviderId, notice: ProviderNotice) => void;

async function readProviders(): Promise<ProvidersRead> {
  try {
    return await window.applycalm.getProviders();
  } catch {
    return "failed";
  }
}

async function readCodex(): Promise<CodexView> {
  try {
    return await window.applycalm.getCodexOverview();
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
    void mine.codex.read(readCodex);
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
    void readers.current.codex.read(readCodex);
  }, []);
  return { read, codex, setCodex, checkProviders, checkCodex };
}

type Checks = ReturnType<typeof useChecks>;

async function install(id: ProviderId, notify: Notify): Promise<void> {
  notify(id, "installingHint");
  try {
    const result = await window.applycalm.installProvider(id);
    notify(id, result.kind === "installed" ? "installed" : "installFailed");
  } catch {
    notify(id, "installFailed");
  }
}

/** Install, through the vendor's own script, and the vendor's guide. */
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
  const onGuide = useCallback((id: ProviderId) => void window.applycalm.openProviderGuide(id), []);
  return { installing, onInstall, onGuide };
}

const SIGN_IN_NOTICES: Record<CodexSignInResult["kind"], ProviderNotice> = {
  signedIn: "signedInDone",
  cancelled: "signInCancelled",
  failed: "signInFailed",
};

async function signIn(setCodex: (view: CodexView) => void, notify: Notify): Promise<void> {
  notify("codex", "signingInHint");
  try {
    const result = await window.applycalm.signInCodex();
    if (result.kind === "signedIn") setCodex(result.overview);
    notify("codex", SIGN_IN_NOTICES[result.kind]);
  } catch {
    notify("codex", "signInFailed");
  }
}

/** Codex's own sign-in, in the person's browser, which they may cancel. */
function useSignIn(setCodex: (view: CodexView) => void, notify: Notify) {
  const [signingIn, setSigningIn] = useState(false);
  const onSignIn = useCallback(() => {
    setSigningIn(true);
    void signIn(setCodex, notify).finally(() => setSigningIn(false));
  }, [setCodex, notify]);
  const onCancelSignIn = useCallback(() => void window.applycalm.cancelCodexSignIn(), []);
  return { signingIn, onSignIn, onCancelSignIn };
}

async function browse(state: SettingsState): Promise<void> {
  const picked = await window.applycalm.chooseCodexBinary();
  if (picked.kind === "chosen") state.choose({ codexPath: picked.path });
}

interface LiveProvidersProps {
  readonly state: SettingsState;
  readonly selected: ProviderId;
}

function CheckedProviders({ state, selected }: LiveProvidersProps) {
  const savedPath = state.settings.codexPath ?? "";
  const savedModel = state.settings.codexModel ?? "";
  const savedEffort = state.settings.codexEffort ?? "";
  const savedSpeed = state.settings.codexServiceTier ?? "";
  const checks = useChecks();
  const [notices, setNotices] = useState<Partial<Record<ProviderId, ProviderNotice>>>({});
  const notify = useCallback<Notify>((id, notice) => {
    setNotices((current) => ({ ...current, [id]: notice }));
  }, []);
  const installs = useInstall(checks, notify);
  const signIns = useSignIn(checks.setCodex, notify);
  return (
    <ProvidersSection
      read={checks.read}
      selected={selected}
      codex={checks.codex}
      savedPath={savedPath}
      savedModel={savedModel}
      savedEffort={savedEffort}
      savedSpeed={savedSpeed}
      signingIn={signIns.signingIn}
      installing={installs.installing}
      notices={notices}
      actions={{
        onRefresh: () => {
          checks.checkProviders();
          checks.checkCodex();
        },
        onInstall: installs.onInstall,
        onGuide: installs.onGuide,
        onSignIn: signIns.onSignIn,
        onCancelSignIn: signIns.onCancelSignIn,
        onPickModel: (model) => state.choose({ codexModel: model }),
        onPickEffort: (codexEffort) => state.choose({ codexEffort }),
        onPickSpeed: (codexServiceTier) => state.choose({ codexServiceTier }),
        onSavePath: (codexPath) => state.choose({ codexPath }),
        onBrowse: () => void browse(state),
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
  return <CheckedProviders key={`${codexPath ?? ""}\0${codexModel ?? ""}`} {...props} />;
}
