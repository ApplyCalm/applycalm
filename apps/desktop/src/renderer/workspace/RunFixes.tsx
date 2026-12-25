// The buttons that settle the end of a run or a refused import. Each opens a place the app already
// has: a provider's page in Settings, or the agent menu by the message box.
import { Bot, Download, type LucideIcon, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { useFrameData } from "../frame/frame-data.ts";
import type { ProviderId } from "../../shared/providers.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { type Fix, fixesOf } from "./run-fixes.ts";

/** Opens the agent menu as a press on its own button does, so it keeps its place and its keys. */
function openAgentMenu() {
  document.querySelector<HTMLElement>("[data-part=agent-picker]")?.click();
}

const SIZES = {
  usual: "min-h-9 gap-2 px-3 text-body font-medium",
  small: "min-h-8 gap-1.5 px-2 text-small",
} as const;

interface SettingsLinkProps {
  readonly icon?: LucideIcon;
  readonly size?: keyof typeof SIZES;
  readonly page: string;
  readonly words: string;
}

/** A link to a page of Settings, which looks as the buttons beside it. */
export function SettingsLink({ icon, size = "small", page, words }: SettingsLinkProps) {
  const { base } = useFrameData();
  return (
    <a
      href={`${base}settings${page}`}
      className={`inline-flex w-fit items-center rounded-control border border-line-strong bg-raised text-ink ${SIZES[size]} hover:bg-lit ${FOCUS}`}
    >
      {icon === undefined ? null : <Icon icon={icon} />}
      {words}
    </a>
  );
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
