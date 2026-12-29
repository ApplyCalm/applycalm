// The row of a tool's page that says a newer version is out, as T3 Code's popover does: Update, how
// far its installer is, and the command to run by hand where ApplyCalm can't or its try failed.
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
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
  readonly news: ToolNews | undefined;
}

type Shown = Pick<UpdateRowProps, "id"> & { readonly news: ToolNews };

export function UpdateRow({ id, news }: UpdateRowProps) {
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
          <Answered id={id} news={news} />
        )}
      </div>
    </div>
  );
}

function Answered({ id, news }: Shown) {
  const { t } = useTranslation();
  const { newer, update } = news;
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
  if (update?.kind === "updating") return <Updating {...{ id, news }} line={update.line} />;
  if (isOut(newer)) return <Newer {...{ id, news, newer, update }} />;
  return (
    <SettingsRow
      title={t("settings.providers.updateFailed")}
      description={t("settings.providers.updateFailedAbout")}
      control={<CheckAgain news={news} />}
      part="update"
    />
  );
}

function CheckAgain({ news }: Pick<Shown, "news">) {
  const { t } = useTranslation();
  return (
    <Button size="small" icon={RefreshCw} onClick={news.onCheck}>
      {t("settings.providers.refresh")}
    </Button>
  );
}

function Updating({ id, news, line }: Shown & { readonly line: string }) {
  const { t } = useTranslation();
  const name = providerName(t, id);
  if (news.waits)
    return (
      <SettingsRow
        title={t("settings.providers.updateWaits")}
        description={t("settings.providers.updateWaitsAbout", { name })}
        part="update"
      />
    );
  return (
    <SettingsRow
      title={t("settings.providers.updating")}
      description={t("settings.providers.updatingAbout", { name })}
      control={
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      }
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

interface NewerProps extends Shown {
  readonly newer: NewerTool;
  /** How the person's last try ended, unless it worked. */
  readonly update: ToolUpdated | undefined;
}

function Newer({ id, news, newer, update }: NewerProps) {
  const { t } = useTranslation();
  const name = providerName(t, id);
  const failed = update?.kind === "failed" || update?.kind === "unchanged";
  const words = { name, version: isolated(newer.version), had: isolated(news.had) };
  return (
    <SettingsRow
      title={t("settings.providers.updateRow")}
      description={t("settings.providers.updateOut", words)}
      control={
        newer.runs ? (
          <Button size="small" onClick={news.onUpdate}>
            {failed ? t("settings.providers.updateAgain") : t("settings.providers.update")}
          </Button>
        ) : undefined
      }
      part="update"
    >
      {update?.kind === "busy" ? (
        <p role="alert" className="text-small text-ink">
          {t("settings.providers.updateBusy", { name })}
        </p>
      ) : null}
      {update?.kind === "unchanged" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.providers.updateUnchanged", words)}
        </p>
      ) : null}
      {update?.kind === "failed" ? <Failed reason={update.reason} /> : null}
      {newer.runs ? null : (
        <p className="text-small text-ink-muted">{t("settings.providers.updateCantRun", words)}</p>
      )}
      {failed || !newer.runs ? <ByHand command={newer.command} news={news} /> : null}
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

function ByHand({ command, news }: Pick<NewerTool, "command"> & Pick<Shown, "news">) {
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
      <div className="flex flex-wrap items-center gap-2">
        {button}
        <CheckAgain news={news} />
      </div>
      {failed}
    </>
  );
}
