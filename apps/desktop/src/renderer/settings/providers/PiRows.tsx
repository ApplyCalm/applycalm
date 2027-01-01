import { useTranslation } from "react-i18next";
import type { ToolKey } from "../../../shared/providers.ts";
import type { PiModels } from "../../../shared/settings.ts";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { MenuModels, NoModels } from "./MenuModels.tsx";
import type { RunsOf } from "./RunsRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import type { ToolModels } from "./tool-models.ts";

interface PiRowsProps extends PickerAccess {
  /** The setup of Pi the page is of. */
  readonly toolKey: ToolKey;
  readonly installed: boolean;
  readonly runs: RunsOf;
  readonly read: ToolModels["pi"];
}

export function PiRows(props: PiRowsProps) {
  const { t } = useTranslation();
  const { toolKey } = props;
  const { viewOf, retry } = props.read;
  const { models, previous } = viewOf(toolKey);
  const checking = models === "checking";
  const listed = checking ? previous : models === "failed" ? undefined : models;
  const available = props.installed && !!listed?.length;
  const why =
    models === "failed" ? t("settings.providers.pi.failed") : t("settings.providers.pi.signIn");
  return (
    <>
      {!props.installed ? null : listed?.length ? (
        <PiMenu models={listed} checking={checking} />
      ) : (
        <NoModels checking={checking} why={why} retry={() => retry(toolKey)} />
      )}
      {props.installed
        ? props.runs(available || (checking ? undefined : false), "no-models", checking)
        : null}
      {/* It comes after the row that adds it, so nothing moves under a press there. */}
      <PickerRow pickerState={props.pickerState} provider="pi" available={available} />
    </>
  );
}

/** The models the menu lists, and that a search by company and role needs another agent. */
function PiMenu({ models, checking }: { readonly models: PiModels; readonly checking: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <MenuModels source="pi" models={models} ids checking={checking} />
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={t("settings.providers.pi.link")}
      />
    </>
  );
}
