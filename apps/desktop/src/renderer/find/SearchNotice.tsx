// What a web search for pages says while it is at work and when it gave none, each end with the
// buttons that lead on (ARCHITECTURE §6.6).
import {
  CircleAlert,
  CircleStop,
  FileSearch,
  type LucideIcon,
  Search,
  WifiOff,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look, LookProblem } from "../../shared/find-jobs.ts";
import { cliOf, type Settings } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";
import { Notice, ProviderQuestion, RunRefused } from "../cv-import/RunNotice.tsx";
import { searchesWeb } from "./can-search.ts";
import { NewSteps } from "./NewSteps.tsx";
import { recipientOf } from "./recipient.ts";
import { looksFor, SearchWays } from "./SearchWays.tsx";

interface SearchNoticeProps {
  readonly look: Look;
  readonly state: SettingsState;
  /** The person says yes to the provider the search asked about. */
  readonly confirm: () => void;
}

interface EndProps {
  readonly icon: LucideIcon;
  readonly iconClass?: string;
  readonly title: string;
  readonly text: string;
}

function End({ icon, iconClass = "text-ink-muted", title, text }: EndProps) {
  return (
    <Notice icon={icon} iconClass={iconClass} title={title}>
      <p className="text-small text-ink-muted">{text}</p>
    </Notice>
  );
}

/** The ends of a web search alone, which LookNotice.tsx leaves to this file. */
const OF_SEARCH = ["noPages", "noResults", "noSearch", "searchKey", "offline"] as const;
type OfSearch = (typeof OF_SEARCH)[number];
export const isOfSearch = (problem: LookProblem): problem is OfSearch =>
  OF_SEARCH.some((each) => each === problem);

/** A list that was read can end with no answer too. */
type Own = OfSearch | "noAnswer";
const isOwn = (problem: LookProblem): problem is Own =>
  problem === "noAnswer" || isOfSearch(problem);

interface OwnEndProps {
  readonly problem: Own;
  readonly settings: Settings;
  /** Whether an earlier search left pages, which stand under this. */
  readonly earlier: boolean;
}

interface Said extends Pick<EndProps, "icon" | "title" | "text"> {
  /** Whether something has to change before a search can work. */
  readonly warns?: true;
}

/** Why the search gave no page, where no part of the app says it already. */
function OwnEnd({ problem, settings, earlier }: OwnEndProps) {
  const { t } = useTranslation();
  const { name } = recipientOf(t, settings);
  const cannot: Said = {
    icon: CircleAlert,
    warns: true,
    title: t("findPages.end.noSearchTitle", { name }),
    text: t("findPages.end.noSearch"),
  };
  // The person picked another since.
  const canNow: Said = {
    icon: Search,
    title: t("findPages.end.canNowTitle", { name }),
    text: t("findPages.end.canNow"),
  };
  const ends: Record<Own, Said> = {
    noPages: earlier
      ? {
          icon: FileSearch,
          title: t("findPages.end.noNewTitle"),
          text: t("findPages.end.noNew"),
        }
      : {
          icon: FileSearch,
          title: t("findPages.end.noPagesTitle"),
          text: t("findPages.end.noPages"),
        },
    noResults: {
      icon: FileSearch,
      title: t("findPages.end.noResultsTitle"),
      text: t("findPages.end.noResults"),
    },
    noSearch: searchesWeb(settings) ? canNow : cannot,
    searchKey: {
      icon: CircleAlert,
      warns: true,
      title: t("findPages.end.searchKeyTitle"),
      text: t("findPages.end.searchKey"),
    },
    offline: {
      icon: WifiOff,
      warns: true,
      title: t("findPages.end.offlineTitle"),
      text: t("findPages.end.offline"),
    },
    noAnswer: {
      icon: CircleAlert,
      warns: true,
      title: t("findJobs.state.noAnswerTitle"),
      text: t("findJobs.state.noAnswer"),
    },
  };
  const { warns, ...said } = ends[problem];
  return <End {...said} iconClass={warns ? "text-attention" : "text-ink-muted"} />;
}

/** Why the search ended with no page. */
function Why({ look, state }: Pick<SearchNoticeProps, "look" | "state">) {
  const { settings } = state;
  const { t } = useTranslation();
  const { stage, problem, resetsAt } = look;
  if (stage === "stopped")
    return (
      <End
        icon={CircleStop}
        title={t("findJobs.state.stoppedTitle")}
        text={t("findPages.end.stopped")}
      />
    );
  // The other problems are those of a page that was read.
  if (problem === null || problem === "provider" || problem === "noList") return null;
  if (problem === "nothingNew" || problem === "noProfile") return null;
  if (isOwn(problem))
    return <OwnEnd problem={problem} settings={settings} earlier={look.pages.length > 0} />;
  return (
    <RunRefused
      refused={{ reason: problem, ...(resetsAt === null ? {} : { resetsAt: new Date(resetsAt) }) }}
      cli={cliOf(settings.cliModel)}
      account={settings.agentSetup}
      again={undefined}
      picker={null}
      words={{
        again: t("findPages.again"),
        usageLimit: t("findPages.end.limit"),
        usageLimitAt: (when) => t("findPages.end.limitAt", { when }),
        stopped: t("findPages.end.cut"),
        kept: t("findPages.end.kept"),
      }}
    />
  );
}

/** The ends another AI can help with. No other page, no internet and a Stop are not among them. */
const helpsAgent = ({ stage, problem }: Look): boolean =>
  stage === "failed" && problem !== "noPages" && problem !== "offline";

/** What a search that gave no new page says. It belongs to that end, and a new search has its own. */
export function SearchNotice({ look, state, confirm }: SearchNoticeProps) {
  const { t } = useTranslation();
  const [toSite, setToSite] = useState(false);
  const { problem, provider } = look;
  // With nothing to send there is nothing to ask. It comes back with a word put back.
  if (provider !== null && !looksFor(look)) return <SearchWays look={look} state={state} />;
  if (provider !== null)
    return (
      <ProviderQuestion
        title={t("findPages.end.provider")}
        provider={provider.places}
        eachTime={provider.eachTime}
        confirm={confirm}
      />
    );
  // Its title says that the pages under it are from before.
  const says = problem === "noPages" || look.pages.length === 0;
  return (
    <>
      {toSite ? <NewSteps list={look.id} /> : <Why look={look} state={state} />}
      {says ? null : <p className="text-small text-ink-muted">{t("findPages.end.earlier")}</p>}
      <SearchWays
        look={look}
        state={state}
        wordsFirst={problem === "noPages" && !toSite}
        menu={helpsAgent(look)}
        onSite={toSite ? undefined : () => setToSite(true)}
      />
    </>
  );
}
