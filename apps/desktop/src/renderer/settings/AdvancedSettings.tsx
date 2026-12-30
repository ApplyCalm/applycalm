import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import type { Part } from "./parts.ts";
import { providerName } from "./providers/provider-words.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { TraceSettings, type TraceSettingsProps } from "./TraceSettings.tsx";

function OwnSetupConfirm({
  name,
  warning,
  onConfirm,
  onCancel,
}: {
  readonly name: string;
  readonly warning: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      data-part="own-setup-warning"
      className="flex flex-col gap-3 rounded-control bg-sunken p-3"
    >
      <p className="text-body text-ink">{warning}</p>
      <p className="text-small text-ink-muted">{t("settings.advanced.keeps")}</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="main" size="small" onClick={onConfirm}>
          {t("settings.advanced.confirm", { name })}
        </Button>
        <Button size="small" onClick={onCancel}>
          {t("settings.advanced.cancel")}
        </Button>
      </div>
    </div>
  );
}

interface OwnSetupRowProps {
  readonly name: string;
  readonly enabled: boolean;
  readonly choose: (enabled: boolean) => void;
  readonly onNote: string;
  readonly warning: string;
  /** Whether its warning is open, and how to open or close it. */
  readonly warns: boolean;
  readonly warn: (open: boolean) => void;
}

/**
 * Whether a tool runs locked, or with the person's own setup, which it turns on only after its
 * warning is confirmed (DEVELOPERS.md).
 */
function OwnSetupRow(props: OwnSetupRowProps) {
  const { name, enabled, choose, onNote, warning, warns, warn } = props;
  const { t } = useTranslation();
  const turn = warns ? undefined : (
    <Button
      size="small"
      onClick={() => {
        if (enabled) choose(false);
        else warn(true);
      }}
    >
      {enabled ? t("settings.advanced.turnOff") : t("settings.advanced.turnOn", { name })}
    </Button>
  );
  return (
    <SettingsRow
      heading="h3"
      title={name}
      description={enabled ? onNote : t("settings.advanced.offNote", { name })}
      control={turn}
    >
      {warns ? (
        <OwnSetupConfirm
          name={name}
          warning={warning}
          onConfirm={() => {
            warn(false);
            choose(true);
          }}
          onCancel={() => warn(false)}
        />
      ) : null}
    </SettingsRow>
  );
}

interface OwnSetupProps {
  readonly state: SettingsState;
  /** Opens on the warning of Codex, as the preview's address for it draws it. */
  readonly warning?: boolean;
}

/** How each tool runs that can run with the person's own setup. */
function OwnSetup({ state, warning = false }: OwnSetupProps) {
  const { t } = useTranslation();
  const { ownSetup, ownSetupTools = [] } = state.settings;
  // One warning at a time, so a yes is to the one the person reads.
  const [open, setOpen] = useState(warning ? "codex" : undefined);
  const warnsOf = (tool: string) => ({
    warns: open === tool,
    warn: (opens: boolean) => setOpen(opens ? tool : undefined),
  });
  return (
    <SettingsSection
      title={t("settings.advanced.section")}
      part="advanced-settings"
      after={<SaveFailed state={state} />}
    >
      <OwnSetupRow
        name={providerName(t, "codex")}
        enabled={ownSetup === true}
        choose={(on) => state.choose({ ownSetup: on })}
        onNote={t("settings.advanced.onNote")}
        warning={t("settings.advanced.warning")}
        {...warnsOf("codex")}
      />
      <OwnSetupRow
        name={providerName(t, "claude")}
        enabled={ownSetupTools.includes("claude")}
        choose={(on) => state.choose({ ownSetupTools: on ? ["claude"] : [] })}
        onNote={t("settings.advanced.claudeOnNote")}
        warning={t("settings.advanced.claudeWarning")}
        {...warnsOf("claude")}
      />
    </SettingsSection>
  );
}

interface AdvancedSettingsProps
  extends Omit<OwnSetupProps, "state">, Omit<TraceSettingsProps, "state"> {
  readonly stateOf: (part: Part) => SettingsState;
}

/** Settings' Advanced: how the AI runs, and where a developer's traces go. */
export function AdvancedSettings({ stateOf, ...props }: AdvancedSettingsProps) {
  return (
    <>
      <OwnSetup {...props} state={stateOf("advanced")} />
      <TraceSettings {...props} state={stateOf("traces")} />
    </>
  );
}
