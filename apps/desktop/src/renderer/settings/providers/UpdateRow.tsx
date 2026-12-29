import { useTranslation } from "react-i18next";
import type { ProviderId } from "../../../shared/providers.ts";
import type { NewerAnswer, NewerTool } from "../../../shared/tool-calls.ts";
import { isolated } from "../../format.ts";
import { Code, useCopy } from "../outside/ConnectRows.tsx";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

interface UpdateRowProps {
  readonly id: ProviderId;
  /** The version that runs now. */
  readonly version: string;
  readonly newer: NewerAnswer | undefined;
}

/** That a newer version is out, and the command that brings it, as T3 Code's popover says it. */
export function UpdateRow({ id, version, newer }: UpdateRowProps) {
  const { t } = useTranslation();
  if (newer === undefined) return null;
  if (newer !== "failed") return <Newer {...{ id, version, newer }} />;
  return (
    <SettingsRow
      title={t("settings.providers.updateFailed")}
      description={t("settings.providers.updateFailedAbout")}
      part="update"
    />
  );
}

function Newer({ id, version, newer }: UpdateRowProps & { readonly newer: NewerTool }) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: newer.command,
    words: t("settings.providers.copyCommand"),
  });
  const words = {
    name: providerName(t, id),
    version: isolated(newer.version),
    had: isolated(version),
  };
  return (
    <SettingsRow
      title={t("settings.providers.updateRow")}
      description={
        // Only PowerShell takes a path in quotes this way.
        newer.command.startsWith("& ")
          ? t("settings.providers.updateOutPowerShell", words)
          : t("settings.providers.updateOut", words)
      }
      control={button}
      part="update"
    >
      <Code part="update-command">{newer.command}</Code>
      {failed}
    </SettingsRow>
  );
}
