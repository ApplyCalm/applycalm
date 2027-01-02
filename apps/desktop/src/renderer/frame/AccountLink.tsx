import { LogIn, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { NamedAgent } from "../../shared/job.ts";
import { providerOf } from "../../shared/providers.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { SettingsLink } from "../workspace/RunFixes.tsx";
import { takesKey, useLineWords } from "./line-words.ts";

/** The way to the page of an agent's account in Settings, where the person signs in to it or adds its key. */
export function AccountLink({ agent }: { readonly agent: NamedAgent }) {
  const { t } = useTranslation();
  const { accountName } = useLineWords();
  const provider = providerOf(agent);
  const page = `/${provider}${agent.account === null ? "" : `/${agent.account}`}`;
  return takesKey(agent) ? (
    <SettingsLink
      icon={Settings}
      page={page}
      words={t("run.fix.open", { name: providerName(t, provider) })}
    />
  ) : (
    <SettingsLink
      icon={LogIn}
      pointing
      page={page}
      words={t("line.signIn", { name: accountName(agent) })}
    />
  );
}
