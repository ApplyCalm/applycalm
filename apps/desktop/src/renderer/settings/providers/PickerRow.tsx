import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { SettingsState } from "../../use-settings.ts";
import { SettingsRow } from "./SettingsRow.tsx";

export interface PickerAccess {
  readonly pickerState?:
    | (Pick<SettingsState, "settings" | "choose"> & {
        readonly headingRef?: RefObject<HTMLHeadingElement | null>;
      })
    | undefined;
}

export function PickerRow({
  pickerState,
  provider,
  available,
  checking,
}: PickerAccess & {
  readonly provider: "pi" | "opencode";
  readonly available: boolean;
  readonly checking?: boolean;
}) {
  const { t } = useTranslation();
  if (!pickerState) return null;
  const { settings, choose } = pickerState;
  const pi = provider === "pi";
  const kept = pi ? settings.piInPicker : settings.directInPicker;
  if (!available && !kept) return null;
  const waiting = !kept && checking;
  const name = pi ? t("settings.providers.names.pi") : t("settings.providers.names.opencode");
  const change = () => choose(pi ? { piInPicker: !kept } : { directInPicker: !kept });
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
