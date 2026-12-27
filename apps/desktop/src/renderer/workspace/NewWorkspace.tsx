import { BookmarkPlus, Building2, Link } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, use, useEffect, useRef } from "react";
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
import { defaultAgent } from "../../shared/fallback.ts";
import {
  linkOnly,
  shownAgentOf,
  type StartsWith,
  startsWithAgent,
} from "../../shared/shown-agent.ts";
import type { SettingsState } from "../use-settings.ts";
import { OutsideJobCard } from "./OutsideJobCard.tsx";
import { NewBrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { DraftOwnerContext } from "./kept.ts";
import { usePickedHere } from "./kept-pick.ts";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { goesToWords } from "./handover-words.ts";
import { HandoverNote, TrainingNote } from "./TrainingNote.tsx";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { isNewWorkspaceHash, linkStarter, type LinkStarter } from "./new-start.ts";
import { StandInContext, useStandIn } from "./stand-in.ts";
import { SettingsAgentPicker } from "./SettingsAgentPicker.tsx";
import { STAND_IN_WORDS, StandInNotice } from "./StandInNotice.tsx";

interface NewWorkspaceProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Drives the real tab, where a preview page draws the browser from the design. */
  readonly live?: boolean;
  /** The job search the new application starts in, or null for none. */
  readonly search?: string | null;
}

interface WayProps {
  readonly icon: LucideIcon;
  readonly text: string;
}

/** One of the three ways to add a job (PRD, Journey B step 1). */
function Way({ icon, text }: WayProps) {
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

interface AgentNoteProps {
  readonly live: boolean;
  readonly settings: StartsWith;
  /** It stands in the notice over the message box, which has room for one paragraph. */
  readonly inNotice: boolean;
}

/** Who gets what the person's agent sends, and what a search takes. */
function AgentNote({ live, settings, inNotice }: AgentNoteProps) {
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
  if (!notes) {
    const open = live ? () => window.applycalm.openDataControls() : undefined;
    const says = t("limits.codexSends", { name: providerName(t, "codex") });
    return inNotice ? <HandoverNote says={says} open={open} /> : <TrainingNote open={open} />;
  }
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

interface AddJobProps {
  readonly links: boolean;
  /** Who gets what the agent sends, or nothing where a notice over the box says it. */
  readonly note: ReactNode;
}

/**
 * Where the feed will be: the ways to add a job, and what the agent does first. A job that waits
 * for an answer has their room.
 */
function AddJob({ links, note }: AddJobProps) {
  const { t } = useTranslation();
  const waits = useFrameData().outside?.job !== undefined;
  return (
    <section
      aria-labelledby="add-job"
      className="mb-2 flex min-h-0 flex-1 flex-col justify-end-safe gap-4 overflow-y-auto px-4 pt-2 pb-4"
    >
      <OutsideJobCard />
      <h2 id="add-job" className="text-heading font-medium">
        {t("start.title")}
      </h2>
      {waits ? null : (
        <>
          <ul className="flex flex-col gap-3 text-body">
            <Way icon={Link} text={t("start.link")} />
            {links ? null : <Way icon={Building2} text={t("start.named")} />}
            <Way icon={BookmarkPlus} text={t("start.browse")} />
          </ul>
          <p className="text-small text-ink-muted">{t("start.next")}</p>
        </>
      )}
      {note}
    </section>
  );
}

/** Starts what the box sends, in `search`, for as long as the page shows it. */
function useStarter(search: string | null) {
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
  return starter;
}

/**
 * Who starts a new application in `search`: the agent picked on this page, else the fallback one
 * while it stands in, else the job search's own or Settings'.
 */
function useNewAgent(search: string | null, state: SettingsState, live: boolean) {
  const { searches } = useFrameData();
  const { standIn, to, ...reading } = useStandIn(search, state.settings, live);
  const { picked, pick } = usePickedHere(search, state);
  const own = searches?.find(({ id, ownAgent }) => id === search && ownAgent)?.agent;
  const usual = own ?? defaultAgent(state.settings);
  const instead = picked === undefined ? standIn : undefined;
  const agent = picked ?? instead?.fallback ?? usual;
  return {
    ...reading,
    agent,
    standIn: instead,
    to: picked === undefined ? to : { picked },
    onPick: pick(agent),
  };
}

/** The Workspace with no application open, waiting for a job (PRD, Journey B step 1). */
export function NewWorkspace({ route, state, live = false, ...at }: NewWorkspaceProps) {
  const { t } = useTranslation();
  const search = useKnownSearch()(at.search ?? null);
  const { agent, onPick, standIn, to, reading, now, refuse } = useNewAgent(search, state, live);
  const starts = startsWithAgent(agent);
  const links = onlyLinks(starts);
  const note = <AgentNote live={live} settings={starts} inNotice={standIn !== undefined} />;
  const starter = useStarter(search);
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
        <AddJob links={links} note={standIn ? null : note} />
        {standIn ? (
          <StandInNotice standIn={standIn} now={now} onRefuse={refuse}>
            {note}
          </StandInNotice>
        ) : null}
        {/* A link written and not sent is there when the person comes back (kept.ts). */}
        <DraftOwnerContext value={live ? "new" : undefined}>
          <Composer
            working={false}
            placeholder={links ? t("start.askLink") : t("start.ask")}
            max={SENT_MAX}
            notice={standIn && { id: STAND_IN_WORDS, goesTo: goesToWords(t, standIn.fallback) }}
            {...(live
              ? {
                  // The box sends its words trimmed, so the spaces around them count for nothing.
                  canSend: (text: string) => {
                    if (reading) return false;
                    const job = sentJob(text.trim());
                    return links ? job.kind === "link" : job.kind !== "none";
                  },
                  // A start that fails gives the words back to the box, with its line.
                  onSend: async (text: string) =>
                    starter.current?.send(text, to ?? shownAgentOf(starts)),
                  tools: (
                    <SettingsAgentPicker
                      agent={agent}
                      settings={state.settings}
                      starts={t("start.agentApplies")}
                      onPick={onPick}
                    />
                  ),
                }
              : {})}
          />
        </DraftOwnerContext>
      </AgentPane>
      <StandInContext value={reading ? "reading" : to}>
        {live ? <LiveBrowserPane settings={state.settings} /> : <NewBrowserPane />}
      </StandInContext>
    </AppFrame>
  );
}
