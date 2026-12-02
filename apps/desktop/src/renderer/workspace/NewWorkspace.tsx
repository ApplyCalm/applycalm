import { addressToOpen } from "@applycalm/browser-engine/address";
import { BookmarkPlus, Building2, Link } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SidebarButton } from "@applycalm/ui";
import { AppFrame } from "../frame/AppFrame.tsx";
import type { SettingsState } from "../use-settings.ts";
import { NewBrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { Feed } from "./Feed.tsx";
import { restrictedApplication } from "./live-job.ts";
import { LiveBrowserPane } from "./LiveBrowser.tsx";

interface NewWorkspaceProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Drives the real tab, where a preview page draws the browser from the design. */
  readonly live?: boolean;
  /** The link on a restricted site the page opens on, as the preview draws it. */
  readonly refusedAt?: Refused;
}

/** One of the three ways to add a job (PRD, Journey B step 1). */
function Way({ icon, text }: { readonly icon: LucideIcon; readonly text: string }) {
  return (
    <li className="flex items-start gap-3">
      <Icon icon={icon} className="mt-0.5 text-ink-muted" />
      <span>{text}</span>
    </li>
  );
}

/** Where the feed will be: the ways to add a job, and what the agent does first. */
function AddJob() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="add-job"
      className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-y-auto px-4 pb-6"
    >
      <h2 id="add-job" className="text-heading font-medium">
        {t("start.title")}
      </h2>
      <ul className="flex flex-col gap-3 text-body">
        <Way icon={Link} text={t("start.link")} />
        <Way icon={Building2} text={t("start.named")} />
        <Way icon={BookmarkPlus} text={t("start.browse")} />
      </ul>
      <p className="text-small text-ink-muted">{t("start.next")}</p>
    </section>
  );
}

/** A link on a restricted site starts no run: the feed says so and asks for the job. */
export interface Refused {
  readonly link: string;
  readonly site: string;
  readonly at: Date;
}

/** Sends the job link, and opens the Workspace of the application it started. */
async function startJob(sent: string, refuse: (refused: Refused) => void): Promise<void> {
  const result = await window.applycalm.startJob(sent);
  if (result.kind === "started") location.hash = `workspace/${result.application}`;
  if (result.kind === "restricted") refuse({ link: sent, site: result.site, at: new Date() });
}

/** The Workspace with no application open, waiting for a job (PRD, Journey B step 1). */
export function NewWorkspace({ route, state, live = false, refusedAt }: NewWorkspaceProps) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<Refused | undefined>(refusedAt);
  return (
    <AppFrame screen={route} current="workspace" state={state}>
      <div
        data-part="agent"
        className="flex w-agent-narrow shrink-0 flex-col border-e border-line wide:w-agent"
      >
        <header className="flex items-start gap-2 border-b border-line px-4 pt-3 pb-4">
          <SidebarButton />
          <h1 className="text-title leading-snug font-semibold">{t("start.newApplication")}</h1>
        </header>
        {refused === undefined ? (
          <AddJob />
        ) : (
          <Feed
            application={restrictedApplication(refused, t("start.newApplication"), refused.at)}
          />
        )}
        <Composer
          working={false}
          placeholder={t("start.ask")}
          {...(live
            ? {
                canSend: (text: string) => addressToOpen(text.trim()) !== undefined,
                onSend: (text: string) => {
                  void startJob(text, setRefused);
                },
              }
            : {})}
        />
      </div>
      {live ? <LiveBrowserPane /> : <NewBrowserPane />}
    </AppFrame>
  );
}
