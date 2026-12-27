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

/** Whether the provider's models are in the agent menu, and the button that changes it. */
export function PickerRow({
  pickerState,
  provider,
  available,
  checking,
}: PickerAccess & {
  readonly provider: ProviderId;
  readonly available: boolean;
  readonly checking?: boolean;
}) {
  const { t } = useTranslation();
  if (!pickerState) return null;
  const { settings, choose } = pickerState;
  const kept = inMenu(settings, provider);
  if (!available && !kept) return null;
  const waiting = !kept && checking;
  const name = providerName(t, provider);
  const change = () => choose(menuChange(provider, !kept));
  return (
    <SettingsRow
      part="keep-provider"
      title={t("settings.providers.jobMenu")}
      description={
        kept
          ? t("settings.providers.keptInMenu", { name })
          : t("settings.providers.keepInMenu", { name })
      }
      control={
        <Button
          size="small"
          aria-disabled={waiting}
          className="aria-disabled:bg-sunken aria-disabled:text-ink-muted"
          onClick={(event) => {
            if (waiting || event.detail > 1) return;
            if (!available && event.detail === 0) pickerState.headingRef?.current?.focus();
            change();
          }}
        >
          {kept ? t("settings.providers.unkeep") : t("settings.providers.keep")}
        </Button>
      }
    />
  );
}
