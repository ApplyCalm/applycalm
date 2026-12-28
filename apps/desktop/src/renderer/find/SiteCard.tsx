// The card a site gets once, before its first list is read (ARCHITECTURE §6.6). It stands in the
// pane beside the page, so the person sees what they say yes to.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { ChevronDown, ChevronRight, CircleAlert, SearchCheck } from "lucide-react";
import { type ReactNode, use, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { type AsksSite, FindHereContext } from "./find-here.ts";
import { lookInRoute } from "./find-route.ts";
import { recipientOf } from "./recipient.ts";

/** What else the person may want to know, folded under the two lines that say who gets what. */
function More() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`flex w-fit items-center gap-1.5 rounded-control text-body text-ink-muted hover:text-ink ${FOCUS}`}
      >
        <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
        {t("findJobs.site.more")}
      </button>
      <div id={id} hidden={!open} className="ps-6">
        <div className="flex flex-col gap-2 text-small text-ink-muted">
          <p>{t("findJobs.site.compared")}</p>
          <p>{t("findJobs.site.refuses")}</p>
          <p>
            <span className="me-1">{t("findJobs.site.once")}</span>
            <a
              href="#settings/browser/sites"
              className={`rounded-chip text-link underline ${FOCUS}`}
            >
              {t("findJobs.site.sites")}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

interface SiteCardProps {
  readonly asks: AsksSite;
  readonly agent: StartsWith;
}

/** The page the person has open, by its own title and its address. */
function PageOpen({ title, address }: Pick<AsksSite, "title" | "address">) {
  return (
    <div className="flex flex-col gap-1 rounded-card border border-line bg-raised p-3">
      {title === "" ? null : (
        <p dir="auto" className="line-clamp-2 text-body font-medium wrap-anywhere">
          {title}
        </p>
      )}
      <p dir="ltr" title={address} className="line-clamp-2 text-small text-ink-muted wrap-anywhere">
        {address}
      </p>
    </div>
  );
}

function SiteCard({ asks, agent }: SiteCardProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { site, title, address, onYes, onNo } = asks;
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findJobs.site.codex", { name })
    : t("findJobs.site.settings", { name });
  // It answers a press in the toolbar, so the keys go to it, and back there or to the menu that has it.
  useEffect(() => {
    heading.current?.focus();
    return () => {
      const press = document.querySelector<HTMLElement>("[data-part=find-here]");
      const more = document.querySelector<HTMLElement>("[data-part=browser] [data-part=more]");
      (press?.checkVisibility() === true ? press : more)?.focus();
    };
  }, []);
  return (
    <section
      data-part="site-card"
      aria-labelledby={id}
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Escape") onNo();
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <h2
          ref={heading}
          id={id}
          tabIndex={-1}
          className="text-heading font-medium wrap-anywhere outline-none"
        >
          {t("findJobs.site.title", { site: isolated(site) })}
        </h2>
        <PageOpen title={title} address={address} />
        <p className="text-body">{t("findJobs.site.reads", { max: count(JOBS_MAX, locale) })}</p>
        <p className="text-body">
          {vendor === undefined ? unnamed : t("findJobs.site.vendor", { vendor, name })}
        </p>
        <p className="text-body">{t("findJobs.site.profile")}</p>
        <p className="flex items-start gap-2 text-body">
          <Icon icon={CircleAlert} className="mt-0.5 text-attention" />
          <span className="min-w-0 flex-1">{t("findJobs.site.limits")}</span>
        </p>
        <More />
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
        <Button onClick={onNo}>{t("findJobs.site.no")}</Button>
        <Button kind="main" icon={SearchCheck} onClick={() => onYes(shownAgentOf(agent))}>
          {t("findJobs.site.yes")}
        </Button>
      </footer>
    </section>
  );
}

/** What the pane beside a page holds, or the card in its place while a site asks for a yes. */
export function BesidePage({ children }: { readonly children: ReactNode }) {
  const here = use(FindHereContext);
  const route = use(PageAddressContext).current();
  const card = here?.asks;
  const isHere = card?.search === undefined || card.search === lookInRoute(route);
  const asks = isHere ? card : undefined;
  return (
    <>
      {/* Kept as it stood, with what the person wrote there. */}
      <div className={asks === undefined ? "contents" : "hidden"}>{children}</div>
      {here === undefined || asks === undefined ? null : (
        <SiteCard key={asks.address} asks={asks} agent={here.agent} />
      )}
    </>
  );
}
