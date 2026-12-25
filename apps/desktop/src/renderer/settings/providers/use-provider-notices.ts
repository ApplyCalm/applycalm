import { useCallback, useState } from "react";
import type { Settings } from "../../../shared/settings.ts";
import { PROVIDER_IDS } from "../../../shared/providers.ts";
import { useLastAnswers } from "./last-answers.ts";
import type { CodexView } from "./provider-status.ts";
import type { ProviderNotice } from "./DetailParts.tsx";
import { currentNotices, type InstallationChecks, useInstallations } from "./use-installations.ts";

/** Tells the row `key`, a provider's id or an added setup's, what it last did. */
export type Notify = (key: string, notice: ProviderNotice) => void;

/** What the rows show until this visit's checks answer, and what each row last did. */
export function useProviderNotices(
  checks: InstallationChecks & { readonly codex: CodexView },
  visible: boolean,
  settings: Settings,
  accounts: Readonly<Record<string, CodexView>>,
) {
  const last = useLastAnswers(settings, { ...accounts, codex: checks.codex });
  const keys = [...PROVIDER_IDS, ...(settings.setups ?? []).map(({ id }) => id)];
  const installations = useInstallations(checks, visible, keys, last.toolOf);
  const [notices, setNotices] = useState<Partial<Record<string, ProviderNotice>>>({});
  const kept = currentNotices(notices, installations, keys, last.toolOf);
  if (kept !== notices) setNotices(kept);
  const notify = useCallback<Notify>((key, notice) => {
    setNotices((current) => ({ ...current, [key]: notice }));
  }, []);
  return { shown: { installations, last }, notices, setNotices, notify };
}
