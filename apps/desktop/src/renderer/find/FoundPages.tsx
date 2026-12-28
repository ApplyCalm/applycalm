// The pages a web search listed, each with the press that has its jobs read into the list
// (ARCHITECTURE §6.6). Once each was read they fold into one line over the jobs.
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ListedPage, type Look, lookWorks, type PageShown } from "../../shared/find-jobs.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { searchesWeb } from "./can-search.ts";
import { nextPage, nothingNew, searchEnded, showsPages, unreadIn, waitingIn } from "./page-list.ts";
import { PageRow } from "./PageRow.tsx";
import { SearchNote } from "./SearchNote.tsx";
import { SearchTrouble } from "./SearchTrouble.tsx";
import { SearchWays } from "./SearchWays.tsx";
import { useWebSearch } from "./use-web-search.ts";

interface FoundPagesProps {
  readonly look: Look;
  /** Which AI searches. */
  readonly state: SettingsState;
}

/** Opens a page and reads nothing, and says why one did not open. */
function useOpens(search: string) {
  const [trouble, setTrouble] = useState<Exclude<PageShown, "opened" | "away">>();
  const latest = useRef(0);
  const [opening, setOpening] = useState<string>();
  const open = (page: string) => {
    setTrouble(undefined);
    setOpening(page);
    latest.current += 1;
    const mine = latest.current;
    // An answer about a page pressed before says nothing of this one.
    const says = (shown: PageShown) => {
      const opened = shown === "opened" || shown === "away";
      if (mine !== latest.current) return;
      setTrouble(opened ? undefined : shown);
      setOpening(undefined);
    };
    window.applycalm.openLookPage({ search, page }).then(says, (error: unknown) => {
      window.reportError(error);
      says("notOpened");
    });
  };
  return { open, opening, trouble };
}

/** How many of the pages the last search found, until one of them is read. */
function NewPages({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { searched, stage, found } = look;
  if (!searched || stage !== "done" || found === 0) return null;
  return (
    <p role="status" className="px-4 pb-1 text-small">
      {t("findPages.new", { count: found, n: count(found, locale) })}
    </p>
  );
}

interface PageListProps {
  readonly look: Look;
  readonly pages: readonly ListedPage[];
}

/** A row for each of `pages`, and why the last one the person pressed Open on did not open. */
export function PageList({ look, pages }: PageListProps) {
  const { t } = useTranslation();
  const { open, opening, trouble } = useOpens(look.id);
  const next = nextPage(look.pages);
  return (
    <>
      {trouble === undefined ? null : (
        <p role="alert" className="px-4 py-2 text-small text-danger">
          {trouble === "noTab" ? t("findPages.noTab") : t("findPages.notOpened")}
        </p>
      )}
      <ul>
        {pages.map((page) => (
          <PageRow
            key={page.id}
            page={page}
            look={look}
            next={page === next}
            open={open}
            opens={opening === page.id}
          />
        ))}
      </ul>
    </>
  );
}

function PageRows({ look, state }: FoundPagesProps) {
  const { t } = useTranslation();
  return (
    <>
      <NewPages look={look} />
      {unreadIn(look.pages) === 0 ? null : (
        <p className="px-4 pb-1 text-small text-ink-muted">{t("findPages.hint")}</p>
      )}
      <PageList look={look} pages={look.pages} />
      {/* One that ended with none, or with nothing new, has these ways in its notice over the pages. */}
      {lookWorks(look) || searchEnded(look) || nothingNew(look) ? null : (
        <div className="px-4 py-3">
          <SearchWays look={look} state={state} />
        </div>
      )}
    </>
  );
}

/** The pages under one line that opens them. It is open by itself while one is not read yet. */
function Folded({ look, state }: FoundPagesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const unread = unreadIn(look.pages);
  const missed = waitingIn(look);
  const [picked, setPicked] = useState<boolean>();
  // What the person picked holds until the pages have changed.
  const working = lookWorks(look);
  const [worked, setWorked] = useState(working);
  if (worked !== working) {
    setWorked(working);
    setPicked(undefined);
  }
  const open = picked ?? unread + missed > 0;
  return (
    <section aria-label={t("findPages.folded")} data-part="found-pages">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setPicked(!open)}
          className={`flex w-full items-center gap-2 px-4 py-3 text-start text-body font-medium hover:bg-lit ${FOCUS}`}
        >
          <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
          {missed > 0
            ? t("findAgain.foldedUnread", { count: missed, n: count(missed, locale) })
            : unread === 0
              ? t("findPages.folded")
              : t("findPages.foldedUnread", { count: unread, n: count(unread, locale) })}
          {unread + missed === 0 ? (
            <span className="text-small font-normal text-ink-muted">
              {count(look.pages.length, locale)}
            </span>
          ) : null}
        </button>
      </h2>
      <div id={id} hidden={!open}>
        <PageRows look={look} state={state} />
      </div>
    </section>
  );
}

/** A search whose person opened a site by themselves can still have the web searched. */
function Instead({ look, state }: FoundPagesProps) {
  const { t } = useTranslation();
  const web = useWebSearch(state.settings);
  if (!look.wishes.some(({ on }) => on)) return null;
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-6">
      <SearchTrouble web={web} />
      <Button
        size="small"
        icon={Search}
        disabled={web.asking || !searchesWeb(state.settings)}
        onClick={() => void web.ask({ search: look.id, wishes: [] })}
      >
        {t("findPages.instead")}
      </Button>
      <SearchNote settings={state.settings} />
    </div>
  );
}

export function FoundPages({ look, state }: FoundPagesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (look.stage === "new") return <Instead look={look} state={state} />;
  if (!showsPages(look)) return null;
  if (look.jobs.length > 0) return <Folded look={look} state={state} />;
  return (
    <section aria-labelledby="found-pages" data-part="found-pages">
      <h2
        id="found-pages"
        className="flex items-baseline gap-2 px-4 pt-4 pb-1 text-body font-medium"
      >
        {t("findPages.title")}
        <span className="text-small font-normal text-ink-muted">
          {count(look.pages.length, locale)}
        </span>
      </h2>
      <PageRows look={look} state={state} />
    </section>
  );
}
