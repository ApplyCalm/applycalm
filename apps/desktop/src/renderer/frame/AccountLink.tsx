import { Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { NamedAgent } from "../../shared/job.ts";
import { providerOf } from "../../shared/providers.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { SettingsLink } from "../workspace/RunFixes.tsx";

/** The way to the page of an agent's account in Settings, where the person signs in to it. */
export function AccountLink({ agent }: { readonly agent: NamedAgent }) {
  const { t } = useTranslation();
  const provider = providerOf(agent);
  const account = agent.account === null ? "" : `/${agent.account}`;
  return (
    <SettingsLink
      icon={Settings}
      page={`/${provider}${account}`}
      words={t("run.fix.open", { name: providerName(t, provider) })}
    />
  );
}
