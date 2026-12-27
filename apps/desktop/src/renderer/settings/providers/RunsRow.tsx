import { Bot } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ProviderId } from "../../../shared/providers.ts";
import { PageLink } from "../../workspace/PageLink.tsx";
import { inMenu, menuChange, type PickerAccess } from "./PickerRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

interface RunsRowProps extends PickerAccess {
  readonly provider: ProviderId;
  /** Whether new applications start with the setup of this page. */
  readonly inUse: boolean;
}

/**
 * Whether new applications and CV imports start with this page's agent. The person picks one in
 * the message box, as in T3 Code, and the link leads there with the provider in its menu.
 */
export function RunsRow({ provider, inUse, pickerState }: RunsRowProps) {
  const { t } = useTranslation();
  const list = () => {
    if (pickerState && !inMenu(pickerState.settings, provider))
      pickerState.choose(menuChange(provider, true));
  };
  return (
    <SettingsRow
      part="runs"
      title={t("settings.providers.runsRow")}
      description={inUse ? t("settings.providers.runsThis") : t("settings.providers.runsPick")}
      control={
        inUse ? undefined : (
          <PageLink
            icon={Bot}
            to="workspace"
            words={t("settings.providers.runsOpen")}
            onPress={list}
          />
        )
      }
    />
  );
}
