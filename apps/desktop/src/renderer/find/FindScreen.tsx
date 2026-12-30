// The start of Find jobs (screen 1 of the design the owner approved on 2026-12-27): what the
// person looks for, the ways to a job, and the searches they made.
import { Button, Icon, PAGE_ICON, PageHeader } from "@applycalm/ui";
import { Globe, Link, type LucideIcon, UserRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Settings } from "../../shared/settings.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import { Notice } from "../cv-import/RunNotice.tsx";
import { AppFrame } from "../frame/AppFrame.tsx";
import { SaveNotice } from "../frame/SaveNotice.tsx";
import { GoalLine } from "../goal/GoalLine.tsx";
import type { SettingsState } from "../use-settings.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { searchesWeb } from "./can-search.ts";
import { addCvFrom, lookHash, NEW_LOOK } from "./find-route.ts";
import { LookAgent } from "./LookAgent.tsx";
import { SavedLooks } from "./SavedLooks.tsx";
import { SearchNote } from "./SearchNote.tsx";
import { SearchTrouble } from "./SearchTrouble.tsx";
import { StartBox } from "./StartBox.tsx";
import { useSought } from "./use-sought.ts";
import { useWebSearch } from "./use-web-search.ts";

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

/** Without work in the profile there is nothing to compare a job with, so it says so first. */
function NoWork() {
  const { t } = useTranslation();
  return (
    <Notice icon={UserRound} iconClass="text-attention" title={t("findJobs.state.noProfileTitle")}>
      <p className="text-small text-ink-muted">{t("findJobs.noWork")}</p>
      <div className="mt-2">
        <PageLink to={addCvFrom()} words={t("findJobs.state.addCv")} />
      </div>
    </Notice>
  );
}

interface StandingProps {
  readonly settings: Settings;
  readonly noWork: boolean;
}

/** Where the person stands: without work in their profile, and with their goal for the week. */
function Standing({ settings, noWork }: StandingProps) {
  return (
    <>
      {noWork ? <NoWork /> : null}
      <GoalLine settings={settings} />
    </>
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
  const pick = useImportPick(state);
  const web = useWebSearch(state.settings);
  const can = searchesWeb(state.settings);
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
    const wishes = sought.all();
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
            <Standing settings={state.settings} noWork={sought.noWork} />
            <div className="flex flex-col gap-3">
              <StartBox
                sought={sought}
                sending={sending || web.asking || pick.saving}
                onSend={(wishes) => void web.ask({ search: null, wishes })}
                agent={<LookAgent state={state} onPick={pick.onPick} />}
                cannot={can ? undefined : <SearchNote settings={state.settings} />}
              />
              {can ? <SearchNote settings={state.settings} /> : null}
              <SearchTrouble web={web} />
            </div>
            <Ways sending={sending || web.asking} openSite={openSite} />
            <SavedLooks settings={state.settings} />
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
