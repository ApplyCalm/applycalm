// What a web search for pages says while it is at work and when it gave none, each end with the
// buttons that lead on (ARCHITECTURE §6.6).
import { Button } from "@applycalm/ui";
import {
  CircleAlert,
  CircleStop,
  FileSearch,
  Globe,
  type LucideIcon,
  PencilLine,
  Search,
  WifiOff,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look, LookProblem } from "../../shared/find-jobs.ts";
import { cliOf, type Settings } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import { Notice, ProviderQuestion, RunRefused } from "../cv-import/RunNotice.tsx";
import { searchesWeb } from "./can-search.ts";
import { ChangeWords } from "./ChangeWords.tsx";
import { LookAgent } from "./LookAgent.tsx";
import { NewSteps } from "./NewSteps.tsx";
import { recipientOf } from "./recipient.ts";
import { SearchTrouble } from "./SearchTrouble.tsx";
import { useWebSearch, type WebSearch } from "./use-web-search.ts";

interface SearchNoticeProps {
  readonly look: Look;
  readonly state: SettingsState;
  /** The person says yes to the provider the search asked about. */
  readonly confirm: () => void;
}

/** Puts the keys in the browser's address field, where the first step to a site is. */
function toAddress() {
  document.querySelector<HTMLElement>("[data-part=browser] input[inputmode=url]")?.focus();
}

interface SearchAgainProps {
  readonly look: Look;
  readonly web: WebSearch;
  /** While a pick of another AI is saved. */
  readonly off?: boolean;
}

/** Searches with the words as they stand. */
export function SearchAgain({ look, web, off = false }: SearchAgainProps) {
  const { t } = useTranslation();
  const unready = off || web.asking || !look.wishes.some(({ on }) => on);
  return (
    <Button
      size="small"
      icon={Search}
      disabled={unready}
      onClick={() => void web.ask({ search: look.id, wishes: [] })}
    >
      {t("findPages.again")}
    </Button>
  );
}

interface EndProps {
  readonly icon: LucideIcon;
  readonly iconClass?: string;
  readonly title: string;
  readonly text: string;
  readonly children?: ReactNode;
}

function End({ icon, iconClass = "text-ink-muted", title, text, children }: EndProps) {
  return (
    <Notice icon={icon} iconClass={iconClass} title={title}>
      <p className="text-small text-ink-muted">{text}</p>
      <div className="mt-2 empty:hidden">{children}</div>
    </Notice>
  );
}

type Own = "noPages" | "noResults" | "noSearch" | "searchKey" | "offline" | "noAnswer";
const OWN: ReadonlySet<LookProblem> = new Set<Own>([
  "noPages",
  "noResults",
  "noSearch",
  "searchKey",
  "offline",
  "noAnswer",
]);
const isOwn = (problem: LookProblem): problem is Own => OWN.has(problem);

interface OwnEndProps {
  readonly problem: Own;
  readonly settings: Settings;
  readonly picker: ReactNode;
}

interface Said extends Pick<EndProps, "icon" | "title" | "text"> {
  /** Whether something has to change before a search can work. */
  readonly warns?: true;
}

/** Why the search gave no page, where no part of the app says it already. */
function OwnEnd({ problem, settings, picker }: OwnEndProps) {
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
    noPages: {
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
  return (
    <End {...said} iconClass={warns ? "text-attention" : "text-ink-muted"}>
      {picker}
    </End>
  );
}

interface WhyProps extends Pick<SearchNoticeProps, "look" | "state"> {
  /** The agent menu, where another AI can help. */
  readonly picker: ReactNode;
}

/** Why the search ended with no page. */
function Why({ look, state, picker }: WhyProps) {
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
  if (isOwn(problem)) return <OwnEnd problem={problem} settings={settings} picker={picker} />;
  return (
    <RunRefused
      refused={{ reason: problem, ...(resetsAt === null ? {} : { resetsAt: new Date(resetsAt) }) }}
      cli={cliOf(settings.cliModel)}
      account={settings.agentSetup}
      again={undefined}
      picker={picker}
      words={{
        again: t("findPages.again"),
        usageLimit: t("findPages.end.limit"),
        usageLimitAt: (when) => t("findPages.end.limitAt", { when }),
        stopped: t("findPages.end.cut"),
      }}
    />
  );
}

/** The ends another AI can help with. No other page, no internet and a Stop are not among them. */
const helpsAgent = ({ stage, problem }: Look): boolean =>
  stage === "failed" && problem !== "noPages" && problem !== "offline";

export function SearchNotice({ look, state, confirm }: SearchNoticeProps) {
  const { t } = useTranslation();
  const web = useWebSearch(state.settings);
  const pick = useImportPick(state);
  const picker = <LookAgent state={state} onPick={pick.onPick} />;
  const [does, setDoes] = useState<"words" | "site">();
  const { stage, provider } = look;
  // The head says that it goes on by itself.
  if (stage === "searching") return null;
  if (provider !== null)
    return (
      <ProviderQuestion
        title={t("findPages.end.provider")}
        provider={provider.places}
        eachTime={provider.eachTime}
        confirm={confirm}
      />
    );
  if (does === "site") return <NewSteps list={look.id} />;
  return (
    <>
      <Why look={look} state={state} picker={helpsAgent(look) ? picker : null} />
      <SearchTrouble web={web} />
      {does === "words" ? (
        <ChangeWords look={look} web={web} onClose={() => setDoes(undefined)} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <SearchAgain look={look} web={web} off={pick.saving} />
          <Button size="small" icon={PencilLine} onClick={() => setDoes("words")}>
            {t("findPages.change")}
          </Button>
          <Button
            size="small"
            icon={Globe}
            onClick={() => {
              setDoes("site");
              toAddress();
            }}
          >
            {t("findJobs.siteOpen")}
          </Button>
        </div>
      )}
    </>
  );
}
