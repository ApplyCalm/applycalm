import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import type { Part } from "./parts.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { TraceSettings, type TraceSettingsProps } from "./TraceSettings.tsx";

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

interface OwnSetupProps {
  readonly state: SettingsState;
  /** Opens on the warning, as the preview's address for it draws it. */
  readonly warning?: boolean;
}

/**
 * Whether Codex runs locked, or with the person's own setup, which it turns on only after its
 * warning is confirmed (DEVELOPERS.md).
 */
function OwnSetup({ state, warning = false }: OwnSetupProps) {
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

interface AdvancedSettingsProps
  extends Omit<OwnSetupProps, "state">, Omit<TraceSettingsProps, "state"> {
  readonly stateOf: (part: Part) => SettingsState;
}

/** Settings' Advanced: how Codex runs, and where a developer's traces go. */
export function AdvancedSettings({ stateOf, ...props }: AdvancedSettingsProps) {
  return (
    <>
      <OwnSetup {...props} state={stateOf("advanced")} />
      <TraceSettings {...props} state={stateOf("traces")} />
    </>
  );
}
