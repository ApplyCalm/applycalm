import { useTranslation } from "react-i18next";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import { ModelPicker } from "./CodexControls.tsx";
import type { CodexDetailProps } from "./CodexDetail.tsx";
import { traitRows } from "./codex-traits.ts";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { EffortPicker, SpeedPicker } from "./TraitPickers.tsx";

const saved = (value: string) => (value === "" ? undefined : value);

/** The Model row, and the model's Reasoning and Speed rows, each shown when the model offers it. */
export function ModelRows({
  overview,
  props,
}: {
  readonly overview: CodexOverview;
  readonly props: CodexDetailProps;
}) {
  const { t } = useTranslation();
  const disabled = props.busy !== "none";
  const rows = traitRows(overview, {
    effort: saved(props.savedEffort),
    serviceTier: saved(props.savedSpeed),
  });
  return (
    <>
      {overview.models.length === 0 ? null : (
        <SettingsRow
          title={t("settings.providers.modelRow")}
          description={t("settings.providers.modelHelp")}
          control={
            <ModelPicker
              overview={overview}
              selected={props.savedModel}
              onPick={props.actions.onPickModel}
              disabled={disabled}
            />
          }
        />
      )}
      <MenuModels
        source="codex"
        models={overview.models.map(({ id, displayName }) => ({ id, name: displayName }))}
        own={overview.ownModel}
      />
      {rows.effort === null ? null : (
        <SettingsRow
          title={t("settings.providers.reasoningRow")}
          description={t("settings.providers.reasoningHelp")}
          control={
            <EffortPicker
              row={rows.effort}
              onPick={props.actions.onPickEffort}
              disabled={disabled}
            />
          }
        />
      )}
      {rows.speed === null ? null : (
        <SettingsRow
          title={t("settings.providers.speedRow")}
          description={t("settings.providers.speedHelp")}
          control={
            <SpeedPicker row={rows.speed} onPick={props.actions.onPickSpeed} disabled={disabled} />
          }
        />
      )}
    </>
  );
}
