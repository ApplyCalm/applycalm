import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import type { Settings, SettingsChange } from "../../../shared/settings.ts";
import type { SettingsState } from "../../use-settings.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

export interface PickerAccess {
  readonly pickerState?:
    | (Pick<SettingsState, "settings" | "choose"> & {
        readonly headingRef?: RefObject<HTMLHeadingElement | null>;
      })
    | undefined;
}

export function inMenu(settings: Settings, provider: ProviderId): boolean {
  if (provider === "pi") return settings.piInPicker === true;
  if (provider === "opencode") return settings.directInPicker === true;
  return !settings.offMenu?.includes(provider);
}

export function menuChange(provider: ProviderId, shown: boolean): SettingsChange {
  if (provider === "pi") return { piInPicker: shown };
  if (provider === "opencode") return { directInPicker: shown };
  return { menu: { provider, shown } };
}

/** That the provider is in the Agent menu, and the way out of it. The row on applications adds it. */
export function PickerRow({
  pickerState,
  provider,
  available,
}: PickerAccess & {
  readonly provider: ProviderId;
  readonly available: boolean;
}) {
  const { t } = useTranslation();
  if (!pickerState) return null;
  const { settings, choose } = pickerState;
  if (!inMenu(settings, provider)) return null;
  return (
    <SettingsRow
      part="keep-provider"
      title={t("settings.providers.jobMenu")}
      description={t("settings.providers.keptInMenu", { name: providerName(t, provider) })}
      control={
        <Button
          size="small"
          onClick={(event) => {
            if (event.detail > 1) return;
            if (!available && event.detail === 0) pickerState.headingRef?.current?.focus();
            choose(menuChange(provider, false));
          }}
        >
          {t("settings.providers.unkeep")}
        </Button>
      }
    />
  );
}
