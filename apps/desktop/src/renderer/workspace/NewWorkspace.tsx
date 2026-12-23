import { BookmarkPlus, Building2, Link } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SidebarButton } from "@applycalm/ui";
import { SENT_MAX, sentJob } from "../../shared/sent-job.ts";
import { SearchCrumb } from "../applications/SearchCrumb.tsx";
import { useKnownSearch } from "../applications/use-known-search.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { AgentPane } from "./AgentPane.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import { cliOf } from "../../shared/settings.ts";
import { shownAgentOf, type StartsWith, startsWith } from "../../shared/shown-agent.ts";
import type { SettingsState } from "../use-settings.ts";
import { NewBrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { DraftOwnerContext } from "./kept.ts";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { TrainingNote } from "./TrainingNote.tsx";
import { cliWords } from "../settings/providers/provider-words.ts";
import { linkOnly } from "./live-agent.ts";
import { isNewWorkspaceHash, linkStarter, type LinkStarter } from "./new-start.ts";

interface NewWorkspaceProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Drives the real tab, where a preview page draws the browser from the design. */
  readonly live?: boolean;
  /** The job search the new application starts in, or null for none. */
  readonly search?: string | null;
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

/** Whether the agent new applications start with can't look for a job named in words. */
const onlyLinks = ({ piModel, cliModel }: StartsWith) =>
  piModel !== undefined || linkOnly({ cli: cliOf(cliModel) });

/** Who gets what the person's agent sends, and what a search takes. */
function AgentNote({ live, settings }: { readonly live: boolean; readonly settings: StartsWith }) {
  const { t } = useTranslation();
  const { piModel, openCode } = settings;
  const cli = cliOf(settings.cliModel);
  const notes = cli
    ? [
        t("training.cli", cliWords(t, cli)),
        ...(linkOnly({ cli }) ? [t("settings.providers.cli.link", cliWords(t, cli))] : []),
      ]
    : piModel
      ? [t("training.pi", { model: piModel }), t("settings.providers.pi.link")]
      : openCode
        ? [
            t("training.openCode", { model: openCode.model }),
            t("settings.providers.openCode.search"),
          ]
        : undefined;
  if (!notes)
    return <TrainingNote open={live ? () => window.applycalm.openDataControls() : undefined} />;
  return (
    <div className="flex flex-col gap-2 text-small text-ink-muted">
      {notes.map((note) => (
        <p key={note} className="wrap-anywhere">
          {note}
        </p>
      ))}
    </div>
  );
}

/**
 * Where the feed will be: the ways to add a job, what the agent does first, and what a personal
 * ChatGPT plan may do with what Codex sends.
 */
function AddJob({ live, settings }: { readonly live: boolean; readonly settings: StartsWith }) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="add-job"
      className="mb-2 flex min-h-0 flex-1 flex-col justify-end-safe gap-4 overflow-y-auto px-4 pt-2 pb-4"
    >
      <h2 id="add-job" className="text-heading font-medium">
        {t("start.title")}
      </h2>
      <ul className="flex flex-col gap-3 text-body">
        <Way icon={Link} text={t("start.link")} />
        {onlyLinks(settings) ? null : <Way icon={Building2} text={t("start.named")} />}
        <Way icon={BookmarkPlus} text={t("start.browse")} />
      </ul>
      <p className="text-small text-ink-muted">{t("start.next")}</p>
      <AgentNote live={live} settings={settings} />
    </section>
  );
}

/** The Workspace with no application open, waiting for a job (PRD, Journey B step 1). */
export function NewWorkspace({ route, state, live = false, ...at }: NewWorkspaceProps) {
  const { t } = useTranslation();
  const search = useKnownSearch()(at.search ?? null);
  const { searches } = useFrameData();
  const agent = startsWith(
    state.settings,
    searches?.find(({ id }) => id === search),
  );
  const links = onlyLinks(agent);
  const starter = useRef<LinkStarter | undefined>(undefined);
  // Under Settings the job opens behind it, so Close goes back to the application.
  const address = use(PageAddressContext);
  useEffect(() => {
    const current = linkStarter({
      start: (sent, to) => window.applycalm.startJob(sent, to, search),
      open: (application) => {
        address.go(`#workspace/${application}`);
      },
      stillHere: () => isNewWorkspaceHash(address.current()),
    });
    starter.current = current;
    return () => {
      current.leave();
    };
  }, [address, search]);
  return (
    <AppFrame screen={route} current="workspace" state={state}>
      <AgentPane>
        <header className="flex items-start gap-2 border-b border-line px-4 pt-3 pb-4">
          <SidebarButton />
          <div className="min-w-0 flex-1">
            <SearchCrumb search={search} />
            <h1 className="text-title leading-snug font-semibold">{t("start.newApplication")}</h1>
          </div>
        </header>
        <AddJob live={live} settings={agent} />
        {/* A link written and not sent is there when the person comes back (kept.ts). */}
        <DraftOwnerContext value={live ? "new" : undefined}>
          <Composer
            working={false}
            placeholder={links ? t("start.askLink") : t("start.ask")}
            max={SENT_MAX}
            {...(live
              ? {
                  // The box sends its words trimmed, so the spaces around them count for nothing.
                  canSend: (text: string) => {
                    const job = sentJob(text.trim());
                    return links ? job.kind === "link" : job.kind !== "none";
                  },
                  // A start that fails gives the words back to the box, with its line.
                  onSend: async (text: string) => starter.current?.send(text, shownAgentOf(agent)),
                }
              : {})}
          />
        </DraftOwnerContext>
      </AgentPane>
      {live ? <LiveBrowserPane /> : <NewBrowserPane />}
    </AppFrame>
  );
}
