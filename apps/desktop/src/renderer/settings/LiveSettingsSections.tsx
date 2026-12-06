import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContentText } from "@applycalm/ui";
import type { CodexStatus, ConfirmedSite } from "../../shared/settings-info.ts";
import { latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";

type CodexView = CodexStatus | "loading" | "failed";

async function readCodex(): Promise<CodexView> {
  try {
    return await window.applycalm.getCodexStatus();
  } catch {
    return "failed";
  }
}

function CodexSection() {
  const { t } = useTranslation();
  const heading = useId();
  const [status, setStatus] = useState<CodexView>("loading");
  const reads = useRef(latestReads(setStatus));
  useEffect(() => {
    const reader = latestReads(setStatus);
    reads.current = reader;
    void reader.read(readCodex);
    return () => reader.stop();
  }, []);
  const recheck = useCallback(() => {
    setStatus("loading");
    void reads.current.read(readCodex);
  }, []);
  const summary =
    status === "loading"
      ? t("settings.ai.checking")
      : status === "failed"
        ? t("settings.ai.checkFailed")
        : status.kind === "ready"
          ? t("settings.ai.ready", { version: status.version })
          : status.kind === "wrongVersion"
            ? t("settings.ai.wrongVersion", { found: status.found, expected: status.expected })
            : t("settings.ai.missing", { expected: status.expected });
  return (
    <section aria-labelledby={heading} className="flex flex-col items-start gap-2">
      <h2 id={heading} className="text-heading font-medium text-ink">
        {t("settings.ai.title")}
      </h2>
      <p className="text-body text-ink-muted">{summary}</p>
      <Button kind="plain" size="small" disabled={status === "loading"} onClick={recheck}>
        {t("settings.ai.checkAgain")}
      </Button>
    </section>
  );
}

function SiteList({
  sites,
  onRevoke,
}: {
  readonly sites: readonly ConfirmedSite[];
  readonly onRevoke: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="flex w-full max-w-xl flex-col gap-2">
      {sites.map((site) => (
        <li key={site.id} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body text-ink">
              <bdi dir="ltr">{site.domain}</bdi>
            </p>
            {site.company === null && site.roleTitle === null ? null : (
              <ContentText className="text-small text-ink-muted">
                {[site.company, site.roleTitle].filter(Boolean).join(" — ")}
              </ContentText>
            )}
          </div>
          <Button kind="plain" size="small" onClick={() => onRevoke(site.id)}>
            {t("settings.sites.revoke")}
          </Button>
        </li>
      ))}
    </ul>
  );
}

type SitesView = { readonly sites: readonly ConfirmedSite[] } | { readonly failed: "load" };

async function readSites(): Promise<SitesView> {
  try {
    return { sites: await window.applycalm.listConfirmedSites() };
  } catch {
    return { failed: "load" };
  }
}

function SitesSection() {
  const { t } = useTranslation();
  const heading = useId();
  const [loaded, setLoaded] = useState<SitesView | undefined>(undefined);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const reads = useRef(latestReads(setLoaded));
  useEffect(() => {
    const reader = latestReads(setLoaded);
    reads.current = reader;
    void reader.read(readSites);
    return () => reader.stop();
  }, []);
  const revoke = useCallback((id: string) => {
    setRevokeFailed(false);
    void (async () => {
      try {
        await window.applycalm.revokeConfirmedSite(id);
        await reads.current.read(readSites);
      } catch {
        setRevokeFailed(true);
      }
    })();
  }, []);
  return (
    <section aria-labelledby={heading} className="flex flex-col items-start gap-2">
      <h2 id={heading} className="text-heading font-medium text-ink">
        {t("settings.sites.title")}
      </h2>
      {loaded === undefined ? null : "failed" in loaded ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.sites.loadFailed")}
        </p>
      ) : loaded.sites.length === 0 ? (
        <p className="text-body text-ink-muted">{t("settings.sites.none")}</p>
      ) : (
        <SiteList sites={loaded.sites} onRevoke={revoke} />
      )}
      {revokeFailed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.sites.revokeFailed")}
        </p>
      ) : null}
    </section>
  );
}

function DataFeedback({
  exported,
  copied,
  error,
}: {
  readonly exported: string | undefined;
  readonly copied: boolean;
  readonly error: "export" | "copy" | undefined;
}) {
  const { t } = useTranslation();
  return (
    <>
      {exported === undefined ? null : (
        <p role="status" className="flex flex-wrap gap-1 text-small text-ink-muted">
          {t("settings.data.exported")}
          <bdi dir="ltr">{exported}</bdi>
        </p>
      )}
      {copied ? (
        <p role="status" className="text-small text-ink-muted">
          {t("settings.data.copied")}
        </p>
      ) : null}
      {error === "export" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.data.exportFailed")}
        </p>
      ) : error === "copy" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.data.copyFailed")}
        </p>
      ) : null}
    </>
  );
}

function DataSection() {
  const { t } = useTranslation();
  const heading = useId();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<"export" | "copy" | undefined>(undefined);
  const onExport = async () => {
    setError(undefined);
    setExported(undefined);
    setExporting(true);
    try {
      const result = await window.applycalm.exportWorkspace();
      if (result.kind === "exported") setExported(result.folder);
    } catch {
      setError("export");
    } finally {
      setExporting(false);
    }
  };
  const onCopy = async () => {
    setError(undefined);
    setCopied(false);
    try {
      await window.applycalm.copyDiagnostics();
      setCopied(true);
    } catch {
      setError("copy");
    }
  };
  return (
    <section aria-labelledby={heading} className="flex flex-col items-start gap-2">
      <h2 id={heading} className="text-heading font-medium text-ink">
        {t("settings.data.title")}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button kind="plain" size="small" disabled={exporting} onClick={() => void onExport()}>
          {t("settings.data.export")}
        </Button>
        <Button kind="plain" size="small" onClick={() => void onCopy()}>
          {t("settings.data.copyDiagnostics")}
        </Button>
      </div>
      <DataFeedback exported={exported} copied={copied} error={error} />
    </section>
  );
}

function OwnSetupConfirm({
  onConfirm,
  onCancel,
}: {
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      data-part="own-setup-warning"
      className="mt-1 flex max-w-xl flex-col gap-3 rounded-card border border-line bg-raised p-4"
    >
      <p className="text-body text-ink">{t("settings.advanced.warning")}</p>
      <p className="text-small text-ink-muted">{t("settings.advanced.keeps")}</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="main" size="small" onClick={onConfirm}>
          {t("settings.advanced.confirm")}
        </Button>
        <Button size="small" onClick={onCancel}>
          {t("settings.advanced.cancel")}
        </Button>
      </div>
    </div>
  );
}

function AdvancedSection({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const heading = useId();
  const enabled = state.settings.ownSetup === true;
  const [confirming, setConfirming] = useState(false);
  return (
    <section
      aria-labelledby={heading}
      data-part="advanced-settings"
      className="flex flex-col items-start gap-2"
    >
      <h2 id={heading} className="text-heading font-medium text-ink">
        {t("settings.advanced.title")}
      </h2>
      <p className="max-w-xl text-body text-ink-muted">
        {enabled ? t("settings.advanced.onNote") : t("settings.advanced.offNote")}
      </p>
      {confirming ? (
        <OwnSetupConfirm
          onConfirm={() => {
            setConfirming(false);
            state.choose({ ownSetup: true });
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <Button
          kind="plain"
          size="small"
          onClick={() => {
            if (enabled) state.choose({ ownSetup: false });
            else setConfirming(true);
          }}
        >
          {enabled ? t("settings.advanced.turnOff") : t("settings.advanced.turnOn")}
        </Button>
      )}
      {state.saveFailed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.saveFailed")}
        </p>
      ) : null}
    </section>
  );
}

/** Live-only Settings sections for AI status, confirmed sites, workspace data, and Advanced. */
export function LiveSettingsSections({ state }: { readonly state: SettingsState }) {
  return (
    <>
      <CodexSection />
      <SitesSection />
      <DataSection />
      <AdvancedSection state={state} />
    </>
  );
}
