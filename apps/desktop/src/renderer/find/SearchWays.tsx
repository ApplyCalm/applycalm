// The ways on from a web search for pages, under its pages and where it ended with none: the same
// words again, other words or a site, with who gets the words (ARCHITECTURE §6.6).
import { Button } from "@applycalm/ui";
import { Globe, PencilLine, Search } from "lucide-react";
import { type ReactNode, use, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import type { SettingsState } from "../use-settings.ts";
import { searchesWeb } from "./can-search.ts";
import { ChangeWords } from "./ChangeWords.tsx";
import { FindHereContext } from "./find-here.ts";
import { LookAgent } from "./LookAgent.tsx";
import { nextPage } from "./page-list.ts";
import { SearchNote } from "./SearchNote.tsx";
import { SearchTrouble } from "./SearchTrouble.tsx";
import { useWebSearch } from "./use-web-search.ts";

export const looksFor = ({ wishes }: Look): boolean => wishes.some(({ on }) => on);

/** What stands in the way of the words as they are, or what they no longer say of the pages. */
function WordsNow({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const says = !looksFor(look)
    ? t("findPages.allOff")
    : look.otherWords && look.pages.length > 0
      ? t("findPages.otherWords")
      : undefined;
  return says === undefined ? null : <p className="text-small">{says}</p>;
}

interface SearchWaysProps {
  readonly look: Look;
  readonly state: SettingsState;
  /** Whether other words are the way on, as these gave no page. */
  readonly wordsFirst?: boolean;
  /** Whether another AI can help, so its menu stands here. */
  readonly menu?: boolean;
  /** Shows the steps to a site, where that is a way on. */
  readonly onSite?: (() => void) | undefined;
}

/** Whether every page is one the person opened, so no web search was made for it. */
const neverSearched = ({ searched, pages }: Look): boolean =>
  !searched && pages.every(({ own }) => own);

interface WriteFirstProps {
  readonly onWrite: () => void;
  /** The menu of the AI, where another one can help. */
  readonly agent: ReactNode;
}

function WriteFirst({ onWrite, agent }: WriteFirstProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-3">
      {agent}
      <Button size="small" icon={PencilLine} onClick={onWrite}>
        {t("findAgain.write")}
      </Button>
    </div>
  );
}

export function SearchWays({ look, state, wordsFirst, menu, onSite }: SearchWaysProps) {
  const { t } = useTranslation();
  const { settings } = state;
  const web = useWebSearch(settings);
  const pick = useImportPick(state);
  const [changes, setChanges] = useState(false);
  const can = searchesWeb(settings);
  // One press is at work at a time, and a page that opens has its Cancel in its row.
  const opens = use(FindHereContext)?.pressing === true;
  if (changes)
    return (
      <div className="flex flex-col gap-3">
        <SearchTrouble web={web} />
        <ChangeWords look={look} web={web} settings={settings} onClose={() => setChanges(false)} />
      </div>
    );
  const agent = menu || !can ? <LookAgent state={state} onPick={pick.onPick} /> : null;
  // Nothing was ever written, so to write it is the one way on.
  if (look.wishes.length === 0)
    return <WriteFirst onWrite={() => setChanges(true)} agent={agent} />;
  const again = (
    <Button
      size="small"
      icon={Search}
      title={opens ? t("findPages.waitsOpening") : undefined}
      disabled={!can || opens || pick.saving || web.asking || !looksFor(look)}
      onClick={() => void web.ask({ search: look.id, wishes: [] })}
    >
      {neverSearched(look) ? t("findAgain.web") : t("findPages.again")}
    </Button>
  );
  const words = (
    <Button
      // A page that waits has the main button.
      kind={wordsFirst && nextPage(look.pages) === undefined ? "main" : "quiet"}
      size="small"
      icon={PencilLine}
      onClick={() => setChanges(true)}
    >
      {t("findPages.change")}
    </Button>
  );
  return (
    <div className="@container/ways flex flex-col gap-3">
      <SearchTrouble web={web} />
      <WordsNow look={look} />
      {agent}
      <Side three={onSite !== undefined}>
        {wordsFirst ? words : again}
        <Side three={onSite !== undefined}>
          {wordsFirst ? again : words}
          {onSite === undefined ? null : (
            <Button size="small" icon={Globe} onClick={onSite}>
              {t("findJobs.siteOpen")}
            </Button>
          )}
        </Side>
      </Side>
      {looksFor(look) ? <SearchNote settings={settings} /> : null}
    </div>
  );
}

/** Buttons beside each other, or each on a line of its own where one would wrap alone. */
function Side({ three, children }: { readonly three: boolean; readonly children: ReactNode }) {
  const beside = three ? "@min-[28rem]/ways:flex-row" : "@min-[20rem]/ways:flex-row";
  return <div className={`flex flex-col gap-2 ${beside}`}>{children}</div>;
}
