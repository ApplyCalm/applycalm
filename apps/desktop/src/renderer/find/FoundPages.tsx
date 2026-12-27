// The pages a web search listed, each with the press that has its jobs read into the list
// (ARCHITECTURE §6.6). Once jobs are there, the pages fold into one line over them.
import { Button, FOCUS, Icon } from "@applycalm/ui";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  PencilLine,
  Search,
  SearchCheck,
} from "lucide-react";
import { use, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ListedPage, type Look, lookWorks, type PageShown } from "../../shared/find-jobs.ts";
import type { Settings } from "../../shared/settings.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ChangeWords } from "./ChangeWords.tsx";
import { FindHereContext } from "./find-here.ts";
import { SearchAgain } from "./SearchNotice.tsx";
import { SearchTrouble } from "./SearchTrouble.tsx";
import { useWebSearch } from "./use-web-search.ts";

interface FoundPagesProps {
  readonly look: Look;
  /** Which AI searches. */
  readonly settings: Settings;
}

/** What became of a page: read with so many jobs, being read, or not read yet. */
function PageState({ page, reading }: { readonly page: ListedPage; readonly reading: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (reading)
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
        {t("findPages.reading")}
      </span>
    );
  if (page.jobs === null) return t("findPages.unread");
  return page.jobs === 0
    ? t("findPages.readNone")
    : t("findPages.read", { count: page.jobs, n: count(page.jobs, locale) });
}

interface PageRowProps {
  readonly page: ListedPage;
  readonly look: Look;
  /** Whether it is the one to look at next, whose button is the main one. */
  readonly next: boolean;
  readonly open: (page: string) => void;
}

function PageRow({ page, look, next, open }: PageRowProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const working = lookWorks(look);
  const opening = here?.opening === page.id;
  const title = isolated(page.title);
  const site = `${isolated(page.site)} · `;
  const read = page.jobs !== null;
  const off = working || here === undefined || here.pressing;
  return (
    <li data-part="found-page" className="flex flex-col gap-1 border-b border-line px-4 py-3">
      <p className="text-body font-medium wrap-anywhere">
        <bdi>{page.title}</bdi>
      </p>
      <p className="text-small text-ink-muted wrap-anywhere">
        {site}
        <PageState page={page} reading={page.last && look.stage === "reading"} />
      </p>
      {page.why === "" ? null : (
        <p className="text-small wrap-anywhere">
          <bdi>{page.why}</bdi>
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        <Button
          kind={next ? "main" : "quiet"}
          size="small"
          icon={SearchCheck}
          aria-label={
            read ? t("findPages.lookAgainAt", { title }) : t("findPages.lookAt", { title })
          }
          title={working ? t("findPages.waits") : undefined}
          disabled={off}
          onClick={() => here?.lookAt(look.id, page.id)}
        >
          {opening ? t("findPages.opening") : read ? t("findPages.lookAgain") : t("findPages.look")}
        </Button>
        <Button
          kind="plain"
          size="small"
          icon={ExternalLink}
          aria-label={t("findPages.openNamed", { title })}
          onClick={() => open(page.id)}
        >
          {t("findPages.open")}
        </Button>
      </div>
    </li>
  );
}

/** Opens a page and reads nothing, and says why one did not open. */
function useOpens(search: string) {
  const [trouble, setTrouble] = useState<Exclude<PageShown, "opened" | "away">>();
  const latest = useRef(0);
  const open = (page: string) => {
    setTrouble(undefined);
    latest.current += 1;
    const mine = latest.current;
    // An answer about a page pressed before says nothing of this one.
    const says = (shown: PageShown) => {
      const opened = shown === "opened" || shown === "away";
      if (mine === latest.current) setTrouble(opened ? undefined : shown);
    };
    window.applycalm.openLookPage({ search, page }).then(says, (error: unknown) => {
      window.reportError(error);
      says("notOpened");
    });
  };
  return { open, trouble };
}

/** Under the pages: the search once more, with the same words or others. */
function More({ look, settings }: FoundPagesProps) {
  const { t } = useTranslation();
  const web = useWebSearch(settings);
  const [changes, setChanges] = useState(false);
  if (lookWorks(look)) return null;
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <SearchTrouble web={web} />
      {changes ? (
        <ChangeWords look={look} web={web} onClose={() => setChanges(false)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <SearchAgain look={look} web={web} />
          <Button size="small" icon={PencilLine} onClick={() => setChanges(true)}>
            {t("findPages.change")}
          </Button>
        </div>
      )}
    </div>
  );
}

function PageRows({ look, settings }: FoundPagesProps) {
  const { t } = useTranslation();
  const { open, trouble } = useOpens(look.id);
  const next = look.pages.find(({ jobs }) => jobs === null);
  return (
    <>
      {trouble === undefined ? null : (
        <p role="alert" className="px-4 py-2 text-small text-danger">
          {trouble === "noTab" ? t("findPages.noTab") : t("findPages.notOpened")}
        </p>
      )}
      <ul>
        {look.pages.map((page) => (
          <PageRow key={page.id} page={page} look={look} next={page === next} open={open} />
        ))}
      </ul>
      <More look={look} settings={settings} />
    </>
  );
}

/** The pages under one line that opens them, as the jobs come first once there are some. */
function Folded({ look, settings }: FoundPagesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  // The jobs of a page just read stand under this, so it makes way for them.
  const working = lookWorks(look);
  const [worked, setWorked] = useState(working);
  if (worked !== working) {
    setWorked(working);
    if (!working) setOpen(false);
  }
  return (
    <section aria-label={t("findPages.folded")}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={`flex w-full items-center gap-2 px-4 py-3 text-start text-body font-medium hover:bg-lit ${FOCUS}`}
        >
          <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
          {t("findPages.folded")}
          <span className="text-small font-normal text-ink-muted">
            {count(look.pages.length, locale)}
          </span>
        </button>
      </h2>
      <div id={id} hidden={!open}>
        <PageRows look={look} settings={settings} />
      </div>
    </section>
  );
}

/** A search whose person opened a site by themselves can still have the web searched. */
function Instead({ look, settings }: FoundPagesProps) {
  const { t } = useTranslation();
  const web = useWebSearch(settings);
  if (!look.wishes.some(({ on }) => on)) return null;
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-6">
      <SearchTrouble web={web} />
      <Button
        size="small"
        icon={Search}
        disabled={web.asking}
        onClick={() => void web.ask({ search: look.id, wishes: [] })}
      >
        {t("findPages.instead")}
      </Button>
    </div>
  );
}

export function FoundPages({ look, settings }: FoundPagesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (look.stage === "new") return <Instead look={look} settings={settings} />;
  if (look.pages.length === 0) return null;
  if (look.jobs.length > 0) return <Folded look={look} settings={settings} />;
  return (
    <section aria-labelledby="found-pages">
      <h2
        id="found-pages"
        className="flex items-baseline gap-2 px-4 pt-4 pb-1 text-body font-medium"
      >
        {t("findPages.title")}
        <span className="text-small font-normal text-ink-muted">
          {count(look.pages.length, locale)}
        </span>
      </h2>
      <p className="px-4 pb-1 text-small text-ink-muted">{t("findPages.hint")}</p>
      <PageRows look={look} settings={settings} />
    </section>
  );
}
