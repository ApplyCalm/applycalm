// The start of Find jobs (screen 1 of the design the owner approved on 2026-12-27): what the
// person looks for, the ways to a job, and the searches they made.
import { Button, Icon, PAGE_ICON, PageHeader } from "@applycalm/ui";
import { Globe, Link, type LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { SaveNotice } from "../frame/SaveNotice.tsx";
import type { SettingsState } from "../use-settings.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { lookHash, NEW_LOOK } from "./find-route.ts";
import { SavedLooks } from "./SavedLooks.tsx";
import { StartBox } from "./StartBox.tsx";
import { useSought } from "./use-sought.ts";

interface WayProps {
  readonly icon: LucideIcon;
  readonly hue: keyof typeof PAGE_ICON;
  readonly title: string;
  readonly text: string;
  readonly children: ReactNode;
}

function Way({ icon, hue, title, text, children }: WayProps) {
  return (
    <li className="flex flex-col items-start gap-3 rounded-card border border-line bg-raised p-4">
      <div className="flex items-center gap-2">
        <Icon icon={icon} className={PAGE_ICON[hue]} />
        <h2 className="text-body font-medium">{title}</h2>
      </div>
      <p className="flex-1 text-small text-ink-muted">{text}</p>
      {children}
    </li>
  );
}

interface WaysProps {
  readonly sending: boolean;
  readonly openSite: () => void;
}

function Ways({ sending, openSite }: WaysProps) {
  const { t } = useTranslation();
  return (
    <div className="@container/ways">
      <ul className="grid gap-4 @min-[32rem]/ways:grid-cols-2">
        <Way icon={Globe} hue="sky" title={t("findJobs.siteTitle")} text={t("findJobs.siteText")}>
          <Button size="small" disabled={sending} onClick={openSite}>
            {t("findJobs.siteOpen")}
          </Button>
        </Way>
        <Way icon={Link} hue="copper" title={t("findJobs.oneTitle")} text={t("findJobs.oneText")}>
          <PageLink to="workspace/new" words={t("findJobs.oneOpen")} />
        </Way>
      </ul>
    </div>
  );
}

export function FindScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const { t } = useTranslation();
  const sought = useSought();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async (wishes: readonly string[]) => {
    setSending(true);
    try {
      const search = await window.applycalm.addLook({ wishes });
      if (location.hash === `#${route}`) location.hash = lookHash(search);
    } catch (error) {
      window.reportError(error);
      setFailed(true);
    } finally {
      setSending(false);
    }
  };
  /** What the person wrote goes along, and with nothing written the browser opens by itself. */
  const openSite = () => {
    const wishes = sought.join(sought.text);
    if (wishes?.length === 0) location.hash = lookHash(NEW_LOOK);
    else if (wishes !== undefined) void save(wishes);
  };
  return (
    <AppFrame screen={route} current="find" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("findJobs.title")} />
        {failed ? (
          <SaveNotice onDismiss={() => setFailed(false)}>{t("findJobs.addFailed")}</SaveNotice>
        ) : null}
        <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-6">
            <StartBox sought={sought} sending={sending} onSend={(wishes) => void save(wishes)} />
            <Ways sending={sending} openSite={openSite} />
            <SavedLooks />
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
