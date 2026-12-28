// The buttons that settle the end of a run or a refused import. Each opens a place the app already
// has: a page of Settings, My profile, a new application, or the agent menu of the page.
import { Bot, Download, FilePlus, Settings, SquarePen, UserRound } from "lucide-react";
import { type ReactNode, useContext } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { BuildLink } from "../cv-build/BuildLink.tsx";
import { importFrom } from "../cv-import/import-route.ts";
import { PageAddressContext } from "../frame/page-address.ts";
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
  /** Off for a moment, while a press beside it is saved. */
  readonly off: boolean;
  /** The agent menu itself, in place of the button that opens the page's. */
  readonly picker?: ReactNode;
}

function FixButton({ fix, off, picker }: FixButtonProps) {
  const { t } = useTranslation();
  const address = useContext(PageAddressContext);
  if (fix.kind === "addCv") {
    const to = importFrom(address.current());
    return (
      <>
        <PageLink kind="main" size="usual" icon={FilePlus} to={to} words={t("cvs.add")} />
        <BuildLink />
      </>
    );
  }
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
  if (picker !== undefined) return picker;
  return (
    <Button size="small" icon={Bot} aria-disabled={off} onClick={off ? undefined : openAgentMenu}>
      {fix.kind === "agent" ? t("run.fix.agent") : t("run.fix.menu")}
    </Button>
  );
}

type RunFixesProps = Parameters<typeof fixesOf>[1] & {
  readonly reason: Parameters<typeof fixesOf>[0];
  readonly off?: boolean;
  readonly picker?: ReactNode;
};

export function RunFixes({ reason, off = false, picker, ...ended }: RunFixesProps) {
  const fixes = fixesOf(reason, ended);
  if (fixes.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-part="run-fixes">
      {fixes.map((fix) => (
        <FixButton key={fix.kind} fix={fix} off={off} picker={picker} />
      ))}
    </div>
  );
}
