import { BookmarkPlus, Building2, Link, LoaderCircle, SearchCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SidebarButton } from "@applycalm/ui";
import { mostSent, sentJob, startable } from "../../shared/sent-job.ts";
import { SearchCrumb } from "../applications/SearchCrumb.tsx";
import { useKnownSearch } from "../applications/use-known-search.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { FIND_ROUTE } from "../find/find-route.ts";
import { AgentPane } from "./AgentPane.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import { cliOf } from "../../shared/settings.ts";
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
import { boxes } from "./box-draft.ts";
import { DraftOwnerContext, useDraftKey, useKept } from "./kept.ts";
import { LinksFound } from "./LinksFound.tsx";
import { ASKED, menuAsked } from "./menu-ask.ts";
import { pickSent, usePickedHere } from "./picked-here.ts";
import { SearchAgentLine } from "./SearchAgentLine.tsx";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { PageLink } from "./PageLink.tsx";
import { goesToWords } from "./handover-words.ts";
import { HandoverNote, TrainingNote } from "./TrainingNote.tsx";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { isNewIn, linkStarter, type LinkStarter } from "./new-start.ts";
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
          <PageLink icon={SearchCheck} to={FIND_ROUTE} words={t("findJobs.title")} />
        </>
      )}
      {note}
    </section>
  );
}

interface NewPlace {
  readonly search: string | null;
  /** The search the address names, which can be gone since. */
  readonly named: string | null;
}

/** Starts what the box sends, in `search`, for as long as the page shows it. */
function useStarter({ search, named }: NewPlace) {
  const starter = useRef<LinkStarter | undefined>(undefined);
  // Under Settings the job opens behind it, so Close goes back to the application.
  const address = use(PageAddressContext);
  useEffect(() => {
    let dropPick: (() => void) | undefined;
    const current = linkStarter({
      start: (sent, to) => {
        dropPick = pickSent(search);
        return window.applycalm.startJob(sent, to, search);
      },
      started: () => dropPick?.(),
      open: (application) => address.go(`#workspace/${application}`),
      stillHere: () => isNewIn(address.current(), named),
    });
    starter.current = current;
    return () => {
      current.leave();
    };
  }, [address, search, named]);
  return starter;
}

/**
 * Who starts a new application in `search`: the agent picked for it, else the job search's own or the
 * usual one, and the fallback one while it stands in for any of them.
 */
function useNewAgent(search: string | null, state: SettingsState, live: boolean) {
  const known = useFrameData().searches?.find(({ id }) => id === search);
  const inSearch = known?.ownAgent === true ? known : undefined;
  const { named, picked, saving, onPickOver } = usePickedHere(search, state, inSearch?.agent);
  const { standIn, reading, ...at } = useStandIn(search, state.settings, { live, picked });
  const over = picked === undefined ? {} : { picked };
  return {
    ...at,
    standIn,
    inSearch,
    picked,
    saving,
    // What is sent before an answer would go to an agent the page names no more.
    waits: reading || saving,
    agent: standIn?.fallback ?? picked ?? named,
    to: standIn
      ? { fallback: standIn.fallback, instead: standIn.agent, ...over }
      : picked && { picked },
    onPick: onPickOver(standIn?.fallback),
  };
}

type NewAgent = ReturnType<typeof useNewAgent>;

/** The agent menu of the box, and a sign while a pick is saved, which Send waits for. */
function NewTools({ of, state }: { readonly of: NewAgent; readonly state: SettingsState }) {
  const { t } = useTranslation();
  const [asked, ask] = useKept(menuAsked, ASKED);
  return (
    <span className="flex min-w-0 flex-1 items-center justify-end gap-2 rtl:justify-start">
      <span role="status">
        {of.saving ? (
          <span className="flex items-center text-ink-muted" title={t("start.agentSaving")}>
            <Icon icon={LoaderCircle} className="animate-spin motion-reduce:animate-none" />
            <span className="sr-only">{t("start.agentSaving")}</span>
          </span>
        ) : null}
      </span>
      <SettingsAgentPicker
        agent={of.agent}
        settings={state.settings}
        starts={t("start.agentApplies")}
        sticky
        opensAt={asked}
        onOpened={() => ask(() => undefined)}
        onPick={of.onPick}
      />
    </span>
  );
}

/** Sends the box's words to the agent the page names. One that is another by now lets go of the pick. */
function useSendTo(place: NewPlace, state: SettingsState, { agent, to, again }: NewAgent) {
  const starter = useStarter(place);
  return async (text: string) => {
    const dropPick = pickSent(place.search);
    const refused = await starter.current?.send(text, to ?? shownAgentOf(startsWithAgent(agent)));
    // What did not start of a list goes to the same agent once it is sent again.
    if (refused?.reason !== "agentChanged") return refused;
    dropPick();
    await state.saveWith(async () => (await window.applycalm.getSettings()).settings);
    again();
    return refused;
  };
}

interface NewBoxProps extends NewPlace {
  readonly of: NewAgent;
  readonly state: SettingsState;
  readonly live: boolean;
  /** Whether the agent works only from a job link. */
  readonly links: boolean;
}

/** The message box, with what it found in a list of links over it. */
function NewBox({ of, state, live, links, ...place }: NewBoxProps) {
  const { t } = useTranslation();
  const [{ text }] = useKept(boxes, useDraftKey());
  const onSend = useSendTo(place, state, of);
  const { standIn, waits } = of;
  // The box sends its words trimmed, so the spaces around them count for nothing.
  const canSend = (written: string) => !waits && startable(written.trim(), links);
  return (
    <>
      {live ? <LinksFound job={sentJob(text)} /> : null}
      <Composer
        working={false}
        placeholder={links ? t("start.askLink") : t("start.ask")}
        max={mostSent(text)}
        notice={standIn && { id: STAND_IN_WORDS, goesTo: goesToWords(t, standIn.fallback) }}
        // A start that fails gives the words back to the box, with its line.
        {...(live ? { canSend, onSend, tools: <NewTools of={of} state={state} /> } : {})}
      />
    </>
  );
}

/** The Workspace with no application open, waiting for a job (PRD, Journey B step 1). */
export function NewWorkspace({ route, state, live = false, ...at }: NewWorkspaceProps) {
  const { t } = useTranslation();
  const { search: named = null } = at;
  const search = useKnownSearch()(named);
  const of = useNewAgent(search, state, live);
  const { agent, standIn, to, waits, now, refuse, inSearch, picked } = of;
  const starts = startsWithAgent(agent);
  const links = onlyLinks(starts);
  const note = <AgentNote live={live} settings={starts} inNotice={standIn !== undefined} />;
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
        {standIn || inSearch === undefined ? null : (
          <SearchAgentLine
            search={inSearch}
            picked={picked !== undefined}
            settings={state.settings}
          />
        )}
        {/* A link written and not sent is there when the person comes back (kept.ts). */}
        <DraftOwnerContext value={live ? "new" : undefined}>
          <NewBox {...{ search, named, of, state, live, links }} />
        </DraftOwnerContext>
      </AgentPane>
      <StandInContext value={waits ? "reading" : to}>
        {live ? <LiveBrowserPane settings={state.settings} /> : <NewBrowserPane />}
      </StandInContext>
    </AppFrame>
  );
}
