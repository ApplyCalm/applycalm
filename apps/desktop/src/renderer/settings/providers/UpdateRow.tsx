// The row of a tool's page that says a newer version is out, as T3 Code's popover does: Update, how
// far its installer is, and the command to run by hand where ApplyCalm can't or its try failed.
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import type { NewerTool, ToolUpdated } from "../../../shared/tool-calls.ts";
import { isolated } from "../../format.ts";
import { onWindows } from "../../shortcuts.ts";
import { Code, useCopy } from "../outside/ConnectRows.tsx";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import { newsKind, type ToolNews } from "./tool-updates.ts";
import { useKeptFocus } from "./use-kept-focus.ts";
import { isOut } from "./use-newer-tools.ts";

interface UpdateRowProps {
  readonly id: ProviderId;
  /** The version its last check read. */
  readonly version: string;
  readonly news: ToolNews | undefined;
}

export function UpdateRow({ id, version, news }: UpdateRowProps) {
  const { t } = useTranslation();
  // The button goes while its update runs, and the keys stay at the row's words.
  const { words, part } = useKeptFocus();
  const kind = newsKind(news);
  if (news === undefined || kind === undefined) return null;
  return (
    <div {...part}>
      <div ref={words} tabIndex={-1} className="outline-none">
        {kind === "asking" ? (
          <SettingsRow title={t("settings.providers.updateAsking")} part="update" />
        ) : (
          <Answered id={id} version={version} news={news} />
        )}
      </div>
    </div>
  );
}

function Answered({ id, version, news }: UpdateRowProps & { readonly news: ToolNews }) {
  const { t } = useTranslation();
  const { newer, update, onUpdate } = news;
  if (newsKind(news) === "updated" && update?.kind === "updated")
    return (
      <SettingsRow
        title={t("settings.providers.updated")}
        description={t("settings.providers.updatedAbout", {
          name: providerName(t, id),
          version: isolated(update.version),
        })}
        part="update"
      />
    );
  if (update?.kind === "updating") return <Updating id={id} line={update.line} />;
  if (isOut(newer)) return <Newer {...{ id, version, newer, update, onUpdate }} />;
  return (
    <SettingsRow
      title={t("settings.providers.updateFailed")}
      description={t("settings.providers.updateFailedAbout")}
      part="update"
    />
  );
}

function Updating({ id, line }: { readonly id: ProviderId; readonly line: string }) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      title={t("settings.providers.updating")}
      description={t("settings.providers.updatingAbout", { name: providerName(t, id) })}
      part="update"
    >
      {line === "" ? null : (
        <p
          dir="ltr"
          data-part="update-line"
          className="w-fit max-w-full truncate text-small text-ink-muted"
        >
          {line}
        </p>
      )}
    </SettingsRow>
  );
}

interface NewerProps extends Pick<UpdateRowProps, "id" | "version"> {
  readonly newer: NewerTool;
  /** How the person's last try ended, unless it worked. */
  readonly update: ToolUpdated | undefined;
  readonly onUpdate: () => void;
}

function Newer({ id, version, newer, update, onUpdate }: NewerProps) {
  const { t } = useTranslation();
  const name = providerName(t, id);
  const failed = update?.kind === "failed" || update?.kind === "unchanged";
  const words = { name, version: isolated(newer.version), had: isolated(version) };
  return (
    <SettingsRow
      title={t("settings.providers.updateRow")}
      description={t("settings.providers.updateOut", words)}
      control={
        newer.runs ? (
          <Button size="small" onClick={onUpdate}>
            {failed ? t("settings.providers.updateAgain") : t("settings.providers.update")}
          </Button>
        ) : undefined
      }
      part="update"
    >
      {update?.kind === "busy" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.providers.updateBusy", { name })}
        </p>
      ) : null}
      {update?.kind === "unchanged" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.providers.updateUnchanged", words)}
        </p>
      ) : null}
      {update?.kind === "failed" ? <Failed reason={update.reason} /> : null}
      {failed || !newer.runs ? <ByHand command={newer.command} /> : null}
    </SettingsRow>
  );
}

function Failed({ reason }: { readonly reason: string }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col gap-1 text-small text-danger">
      <p>{t("settings.providers.updateBroke")}</p>
      {reason === "" ? null : (
        <p dir="ltr" data-part="update-reason" className="w-fit wrap-anywhere">
          {reason}
        </p>
      )}
    </div>
  );
}

function ByHand({ command }: Pick<NewerTool, "command">) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: command,
    words: t("settings.providers.copyCommand"),
  });
  // Only PowerShell takes a path in single quotes.
  const powerShell = onWindows() && command.includes("'");
  return (
    <>
      <p className="text-small text-ink-muted">
        {powerShell
          ? t("settings.providers.updateByHandPowerShell")
          : t("settings.providers.updateByHand")}
      </p>
      <Code part="update-command" command>
        {command}
      </Code>
      <div>{button}</div>
      {failed}
    </>
  );
}
