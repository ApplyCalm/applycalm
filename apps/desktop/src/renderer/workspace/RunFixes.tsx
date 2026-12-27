// The buttons that settle the end of a run or a refused import. Each opens a place the app already
// has: a page of Settings, My profile, a new application, or the agent menu by the message box.
import { Bot, Download, FilePlus, Settings, SquarePen, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId } from "../../shared/providers.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { PageLink, type PageLinkProps } from "./PageLink.tsx";
import { type Fix, fixesOf } from "./run-fixes.ts";

/** Opens the agent menu as a press on its own button does, so it keeps its place and its keys. */
function openAgentMenu() {
  document.querySelector<HTMLElement>("[data-part=agent-picker]")?.click();
}

interface SettingsLinkProps extends Omit<PageLinkProps, "to"> {
  readonly page: string;
}

/** A link to a page of Settings. */
export const SettingsLink = ({ page, ...link }: SettingsLinkProps) => (
  <PageLink {...link} to={`settings${page}`} />
);

/** My profile, or a part of it such as `/contact`. */
export function ProfileLink({ part = "" }: { readonly part?: string }) {
  const { t } = useTranslation();
  return <PageLink icon={UserRound} to={`profile${part}`} words={t("import.openProfile")} />;
}

interface FixButtonProps {
  readonly fix: Fix;
  readonly menu: boolean;
  /** The agent that failed, which the list of the others leaves shut. */
  readonly failed: ProviderId | undefined;
  /** Off for a moment, while a press beside it is saved. */
  readonly off: boolean;
}

function FixButton({ fix, menu, failed, off }: FixButtonProps) {
  const { t } = useTranslation();
  if (fix.kind === "addCv")
    return (
      <PageLink kind="main" size="usual" icon={FilePlus} to="cv/import" words={t("cvs.add")} />
    );
  if (fix.kind === "profile") return <ProfileLink />;
  if (fix.kind === "newJob")
    return <PageLink icon={SquarePen} to="workspace/new" words={t("run.fix.newJob")} />;
  if (fix.kind === "install" || fix.kind === "open") {
    const name = providerName(t, fix.provider);
    const account = fix.kind === "open" && fix.account !== undefined ? `/${fix.account}` : "";
    const install = fix.kind === "install";
    return (
      <SettingsLink
        icon={install ? Download : Settings}
        page={`/${fix.provider}${account}`}
        words={install ? t("run.fix.install", { name }) : t("run.fix.open", { name })}
      />
    );
  }
  if (!menu) {
    const page = failed === undefined ? "" : `/others/${failed}`;
    return <SettingsLink icon={Bot} page={page} words={t("run.fix.all")} />;
  }
  return (
    <Button size="small" icon={Bot} aria-disabled={off} onClick={off ? undefined : openAgentMenu}>
      {fix.kind === "agent" ? t("run.fix.agent") : t("run.fix.menu")}
    </Button>
  );
}

type RunFixesProps = Parameters<typeof fixesOf>[1] & {
  readonly reason: Parameters<typeof fixesOf>[0];
  readonly off?: boolean;
};

export function RunFixes({ reason, off = false, ...ended }: RunFixesProps) {
  const fixes = fixesOf(reason, ended);
  if (fixes.length === 0) return null;
  const failed = fixes.find((fix) => "provider" in fix)?.provider;
  return (
    <div className="flex flex-wrap items-center gap-2" data-part="run-fixes">
      {fixes.map((fix) => (
        <FixButton key={fix.kind} fix={fix} menu={ended.menu} failed={failed} off={off} />
      ))}
    </div>
  );
}
