import { useTranslation } from "react-i18next";
import type { ProviderId } from "../../../shared/providers.ts";
import type { NewerTool } from "../../../shared/tool-calls.ts";
import { isolated } from "../../format.ts";
import { Code, useCopy } from "../outside/ConnectRows.tsx";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

interface UpdateRowProps {
  readonly id: ProviderId;
  /** The version that runs now. */
  readonly version: string;
  readonly newer: NewerTool | undefined;
}

/** That a newer version is out, and the command that brings it, as T3 Code's popover says it. */
export function UpdateRow({ id, version, newer }: UpdateRowProps) {
  return newer === undefined ? null : <Newer {...{ id, version, newer }} />;
}

function Newer({ id, version, newer }: UpdateRowProps & { readonly newer: NewerTool }) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: newer.command,
    words: t("settings.providers.copyCommand"),
  });
  return (
    <SettingsRow
      title={t("settings.providers.updateRow")}
      description={t("settings.providers.updateOut", {
        name: providerName(t, id),
        version: isolated(newer.version),
        had: isolated(version),
      })}
      control={button}
      part="update"
    >
      <Code part="update-command">{newer.command}</Code>
      {failed}
    </SettingsRow>
  );
}
