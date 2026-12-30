// One page a web search listed: what became of it, and the press that has its jobs read into the
// list (ARCHITECTURE §6.6).
import { Button, IconButton } from "@applycalm/ui";
import { ExternalLink, SearchCheck, Trash2, X } from "lucide-react";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ListedPage, type Look, lookWorks } from "../../shared/find-jobs.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { FindHereContext } from "./find-here.ts";
import { Turning } from "./Turning.tsx";

/** What became of a page: read with so many jobs, being opened or read, or not read yet. */
function PageState({ page, at }: { readonly page: ListedPage; readonly at: string | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (at !== undefined)
    return (
      <span role="status" className="inline-flex items-center gap-1.5 align-top">
        <Turning />
        {at}
      </span>
    );
  if (page.jobs === null) return t("findPages.unread");
  return page.jobs === 0
    ? t("findPages.readNone")
    : t("findPages.read", { count: page.jobs, n: count(page.jobs, locale) });
}

/** Why a page could not be looked at again, and what helps. */
function Trouble({ why }: { readonly why: NonNullable<ListedPage["trouble"]> }) {
  const { t } = useTranslation();
  const words: Record<typeof why, string> = {
    notOpened: t("findAgain.trouble.notOpened"),
    noTab: t("findAgain.trouble.noTab"),
    unreadable: t("findAgain.trouble.unreadable"),
    private: t("findAgain.trouble.private"),
    noList: t("findAgain.trouble.noList"),
    needsYes: t("findAgain.trouble.needsYes"),
    keptOff: t("findAgain.trouble.keptOff"),
  };
  return words[why];
}

function stopsOpening(search: string): void {
  window.applycalm.stopLook(search).catch((error: unknown) => window.reportError(error));
}

/** Takes the page off the search. It comes back with Find jobs here, so nothing asks before. */
function DropButton({ page, look }: Pick<PageRowProps, "page" | "look">) {
  const { t } = useTranslation();
  const pressing = use(FindHereContext)?.pressing === true;
  const [failed, setFailed] = useState(false);
  const drop = () => {
    setFailed(false);
    window.applycalm.dropLookPage({ search: look.id, page: page.id }).catch((error: unknown) => {
      window.reportError(error);
      setFailed(true);
    });
  };
  return (
    <span className="ms-auto flex items-center gap-2">
      {failed ? (
        <span role="alert" className="text-small text-danger">
          {t("findJobs.look.saveFailed")}
        </span>
      ) : null}
      <IconButton
        icon={Trash2}
        name={t("findAgain.dropPage", { title: isolated(page.title) })}
        disabled={pressing || lookWorks(look)}
        onClick={drop}
      />
    </span>
  );
}

interface PageRowProps {
  readonly page: ListedPage;
  readonly look: Look;
  /** Whether it is the one to read next, whose button is the main one. */
  readonly next: boolean;
  readonly open: (page: string) => void;
  /** Whether that press opens it now, so one more would open it again. */
  readonly opens: boolean;
}

/** The press that has the page read, off with the reason while something else is at work. */
function ReadButton({ page, look, next }: Omit<PageRowProps, "open" | "opens">) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const working = lookWorks(look);
  const pressing = here?.pressing === true;
  const read = page.jobs !== null;
  const title = isolated(page.title);
  const why = working ? t("findPages.waits") : pressing ? t("findPages.waitsOpening") : undefined;
  return (
    <Button
      kind={next ? "main" : "quiet"}
      size="small"
      icon={SearchCheck}
      aria-label={read ? t("findPages.lookAgainAt", { title }) : t("findPages.lookAt", { title })}
      title={why}
      disabled={working || pressing || here === undefined}
      onClick={() => here?.lookAt(look.id, page.id)}
    >
      {read ? t("findPages.lookAgain") : t("findPages.look")}
    </Button>
  );
}

export function PageRow({ page, look, next, open, opens }: PageRowProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const opening = here?.opening === page.id;
  const waits = here?.pressing === true;
  const reading = page.last && look.stage === "reading";
  const at =
    opening || opens ? t("findPages.opening") : reading ? t("findPages.reading") : undefined;
  const site = `${isolated(page.site)} · `;
  return (
    <li
      data-part="found-page"
      className="flex flex-col gap-1 border-b border-line px-4 py-3 last:border-b-0"
    >
      <p className="text-body font-medium wrap-anywhere">
        <bdi>{page.title}</bdi>
      </p>
      <p className="text-small text-ink-muted wrap-anywhere">
        {site}
        <PageState page={page} at={at} />
      </p>
      {/* The search's own line may name more jobs than the page gave, once it was read. */}
      {page.why === "" || page.jobs !== null ? null : (
        <p className="text-small wrap-anywhere">
          <bdi>{page.why}</bdi>
        </p>
      )}
      {page.signIn ? <p className="text-small">{t("findPages.signIn")}</p> : null}
      {page.trouble === null || at !== undefined ? null : (
        <p className="text-small">
          <Trouble why={page.trouble} />
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {opening ? (
          <Button size="small" icon={X} onClick={() => stopsOpening(look.id)}>
            {t("findJobs.start.cancel")}
          </Button>
        ) : (
          <ReadButton page={page} look={look} next={next} />
        )}
        {opening || opens ? null : (
          <Button
            kind="plain"
            size="small"
            icon={ExternalLink}
            aria-label={t("findPages.openNamed", { title: isolated(page.title) })}
            title={waits ? t("findPages.waitsOpening") : undefined}
            disabled={waits}
            className="disabled:text-line-strong disabled:hover:bg-transparent"
            onClick={() => open(page.id)}
          >
            {t("findPages.open")}
          </Button>
        )}
        {opening || opens ? null : <DropButton page={page} look={look} />}
      </div>
    </li>
  );
}
