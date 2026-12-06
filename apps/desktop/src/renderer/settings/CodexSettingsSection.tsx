import { CircleAlert, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { CodexOverview } from "../../shared/settings-info.ts";
import { latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import {
  ActionBar,
  BinaryPathField,
  type BusyState,
  ModelPicker,
  type OverviewView,
} from "./CodexControls.tsx";

type Notice =
  | { readonly kind: "connectionOk"; readonly time: string }
  | {
      readonly kind:
        | "checkFailed"
        | "signingInHint"
        | "signedInDone"
        | "signInCancelled"
        | "signInFailed"
        | "installingHint"
        | "installedDone"
        | "installManual"
        | "installFailed";
    };

async function readOverview(): Promise<OverviewView> {
  try {
    return await window.applycalm.getCodexOverview();
  } catch {
    return "failed";
  }
}

function formatCheckedTime(iso: string, language: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(language, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(parsed);
}

function NoticeLine({ notice }: { readonly notice: Notice }) {
  const { t } = useTranslation();
  const isError =
    notice.kind === "checkFailed" ||
    notice.kind === "signInFailed" ||
    notice.kind === "installFailed";
  const text =
    notice.kind === "connectionOk"
      ? t("settings.ai.connectionOk", { time: notice.time })
      : {
          checkFailed: t("settings.ai.checkFailed"),
          signingInHint: t("settings.ai.signingInHint"),
          signedInDone: t("settings.ai.signedInDone"),
          signInCancelled: t("settings.ai.signInCancelled"),
          signInFailed: t("settings.ai.signInFailed"),
          installingHint: t("settings.ai.installingHint"),
          installedDone: t("settings.ai.installedDone"),
          installManual: t("settings.ai.installManual"),
          installFailed: t("settings.ai.installFailed"),
        }[notice.kind];
  return (
    <p
      role={isError ? "alert" : "status"}
      className={`text-small ${isError ? "text-danger" : "text-ink-muted"}`}
    >
      {text}
    </p>
  );
}

function StatusHeadline({ view }: { readonly view: OverviewView }) {
  const { t } = useTranslation();
  if (view === "loading") {
    return (
      <div className="flex items-center gap-2 text-body text-ink">
        <Icon icon={LoaderCircle} className="text-ink-muted" />
        <span>{t("settings.ai.checking")}</span>
      </div>
    );
  }
  if (view === "failed") {
    return (
      <div className="flex items-center gap-2 text-body text-danger">
        <Icon icon={CircleX} className="text-danger" />
        <span>{t("settings.ai.checkFailed")}</span>
      </div>
    );
  }
  const hasVersion = view.version !== "";
  const icon =
    view.state === "ready" ? CircleCheck : view.state === "error" ? CircleX : CircleAlert;
  const tone =
    view.state === "ready"
      ? "text-success"
      : view.state === "error"
        ? "text-danger"
        : "text-attention";
  const text =
    view.state === "ready"
      ? hasVersion
        ? t("settings.ai.ready", { version: view.version })
        : t("settings.ai.readyNoVersion")
      : view.state === "signedOut"
        ? hasVersion
          ? t("settings.ai.signedOut", { version: view.version })
          : t("settings.ai.signedOutNoVersion")
        : view.state === "error"
          ? t("settings.ai.probeError")
          : t("settings.ai.missing");
  return (
    <div className="flex items-center gap-2 text-body font-medium text-ink">
      <Icon icon={icon} className={tone} />
      <span>{text}</span>
    </div>
  );
}

function MetaDetails({ overview }: { readonly overview: CodexOverview }) {
  const { t } = useTranslation();
  const account = !overview.signedIn
    ? t("settings.ai.accountSignedOut")
    : overview.accountKind === "chatgpt"
      ? t("settings.ai.accountChatGpt")
      : overview.accountKind === "apiKey"
        ? t("settings.ai.accountApiKey")
        : t("settings.ai.accountConnected");
  const active = overview.activeModel ?? t("settings.ai.modelDefault");
  return (
    <dl className="flex flex-col gap-1.5 text-small text-ink-muted">
      <div className="flex flex-wrap items-baseline gap-1.5">
        <dt className="font-medium text-ink">{t("settings.ai.accountLabel")}</dt>
        <dd>{account}</dd>
      </div>
      <div className="flex flex-wrap items-baseline gap-1.5">
        <dt className="font-medium text-ink">{t("settings.ai.activeModelLabel")}</dt>
        <dd>
          <bdi dir="ltr">{active}</bdi>
        </dd>
      </div>
      {overview.binaryPath === null ? null : (
        <div className="flex flex-wrap items-baseline gap-1.5">
          <dt className="font-medium text-ink">{t("settings.ai.binaryLabel")}</dt>
          <dd className="min-w-0 break-all">
            <bdi dir="ltr">{overview.binaryPath}</bdi>
          </dd>
        </div>
      )}
    </dl>
  );
}

async function runSignIn(
  setView: (next: OverviewView) => void,
  setNotice: (next: Notice | undefined) => void,
): Promise<void> {
  try {
    const result = await window.applycalm.signInCodex();
    if (result.kind === "signedIn") {
      setView(result.overview);
      setNotice({ kind: "signedInDone" });
    } else {
      setNotice({ kind: result.kind === "cancelled" ? "signInCancelled" : "signInFailed" });
    }
  } catch {
    setNotice({ kind: "signInFailed" });
  }
}

async function runInstall(
  setView: (next: OverviewView) => void,
  setNotice: (next: Notice | undefined) => void,
  setManualGuide: (show: boolean) => void,
): Promise<void> {
  try {
    const result = await window.applycalm.installCodex();
    if (result.kind === "installed") {
      setView(result.overview);
      setNotice({ kind: "installedDone" });
    } else if (result.kind === "manual") {
      setManualGuide(true);
      setNotice({ kind: "installManual" });
    } else {
      setNotice({ kind: "installFailed" });
    }
  } catch {
    setNotice({ kind: "installFailed" });
  }
}

async function runTest(
  language: string,
  setView: (next: OverviewView) => void,
  setNotice: (next: Notice | undefined) => void,
): Promise<void> {
  const fresh = await readOverview();
  setView(fresh);
  if (fresh === "failed") setNotice({ kind: "checkFailed" });
  else if (fresh !== "loading" && fresh.state === "ready") {
    setNotice({ kind: "connectionOk", time: formatCheckedTime(fresh.checkedAt, language) });
  }
}

function useCodexActions(
  language: string,
  setView: (next: OverviewView) => void,
  setNotice: (next: Notice | undefined) => void,
) {
  const [busy, setBusy] = useState<BusyState>("none");
  const [manualGuide, setManualGuide] = useState(false);

  const onTest = useCallback(() => {
    setNotice(undefined);
    setBusy("testing");
    void runTest(language, setView, setNotice).finally(() => setBusy("none"));
  }, [language, setNotice, setView]);

  const onSignIn = useCallback(() => {
    setNotice({ kind: "signingInHint" });
    setBusy("signingIn");
    void runSignIn(setView, setNotice).finally(() => setBusy("none"));
  }, [setNotice, setView]);

  const onInstall = useCallback(() => {
    setManualGuide(false);
    setNotice({ kind: "installingHint" });
    setBusy("installing");
    void runInstall(setView, setNotice, setManualGuide).finally(() => setBusy("none"));
  }, [setNotice, setView]);

  const onCancelSignIn = useCallback(() => {
    void window.applycalm.cancelCodexSignIn();
  }, []);

  return { busy, manualGuide, onTest, onSignIn, onCancelSignIn, onInstall };
}

function CodexPanel({ state }: { readonly state: SettingsState }) {
  const { i18n } = useTranslation();
  const savedPath = state.settings.codexPath ?? "";
  const savedModel = state.settings.codexModel ?? "";
  const [view, setView] = useState<OverviewView>("loading");
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const actions = useCodexActions(i18n.language, setView, setNotice);

  useEffect(() => {
    const reader = latestReads(setView);
    void reader.read(readOverview);
    return () => reader.stop();
  }, []);

  const onBrowse = useCallback(async () => {
    const picked = await window.applycalm.chooseCodexBinary();
    if (picked.kind === "chosen") state.choose({ codexPath: picked.path });
  }, [state]);

  const loaded = view !== "loading" && view !== "failed" ? view : undefined;

  return (
    <div className="flex w-full flex-col gap-4 rounded-card border border-line bg-raised p-4">
      <div className="flex flex-col gap-3">
        <StatusHeadline view={view} />
        {loaded === undefined ? null : <MetaDetails overview={loaded} />}
        <ActionBar view={view} {...actions} />
        {notice === undefined ? null : <NoticeLine notice={notice} />}
      </div>
      {loaded === undefined ? null : (
        <ModelPicker
          overview={loaded}
          selected={savedModel}
          onPick={(model) => state.choose({ codexModel: model })}
        />
      )}
      <BinaryPathField
        savedPath={savedPath}
        onSave={(codexPath) => state.choose({ codexPath })}
        onBrowse={onBrowse}
      />
    </div>
  );
}

/** T3-style Codex setup panel: live probe, Test connection, Sign in, Install, model picker, binary path. */
export function CodexSettingsSection({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const heading = useId();
  const resetKey = `${state.settings.codexPath ?? ""}\0${state.settings.codexModel ?? ""}`;
  return (
    <section
      aria-labelledby={heading}
      data-part="codex-settings"
      className="flex w-full max-w-xl flex-col items-start gap-3"
    >
      <h2 id={heading} className="text-heading font-medium text-ink">
        {t("settings.ai.title")}
      </h2>
      <CodexPanel key={resetKey} state={state} />
    </section>
  );
}
