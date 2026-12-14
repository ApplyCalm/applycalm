import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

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
      className="flex flex-col gap-3 rounded-control bg-sunken p-3"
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

interface AdvancedSettingsProps {
  readonly state: SettingsState;
  /** Opens on the warning, as the preview's address for it draws it. */
  readonly warning?: boolean;
}

/**
 * Settings' Advanced: whether Codex runs locked, or with the person's own setup, which it turns
 * on only after its warning is confirmed (DEVELOPERS.md).
 */
export function AdvancedSettings({ state, warning = false }: AdvancedSettingsProps) {
  const { t } = useTranslation();
  const enabled = state.settings.ownSetup === true;
  const [confirming, setConfirming] = useState(warning);
  const turn = confirming ? undefined : (
    <Button
      size="small"
      onClick={() => {
        if (enabled) state.choose({ ownSetup: false });
        else setConfirming(true);
      }}
    >
      {enabled ? t("settings.advanced.turnOff") : t("settings.advanced.turnOn")}
    </Button>
  );
  return (
    <SettingsSection
      title={t("settings.advanced.section")}
      part="advanced-settings"
      after={<SaveFailed state={state} />}
    >
      <SettingsRow
        heading="h3"
        title={t("settings.advanced.row")}
        description={enabled ? t("settings.advanced.onNote") : t("settings.advanced.offNote")}
        control={turn}
      >
        {confirming ? (
          <OwnSetupConfirm
            onConfirm={() => {
              setConfirming(false);
              state.choose({ ownSetup: true });
            }}
            onCancel={() => setConfirming(false)}
          />
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}
