// The way to a list, before any page is read: three steps, the first with the sites the person
// used before.
import { Button } from "@applycalm/ui";
import { Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { FindHereStep } from "./FindHere.tsx";
import { type KnownSite, knownSites } from "./known-sites.ts";

/** The sites to offer, and none until they are read. */
function useKnownSites(): readonly KnownSite[] {
  const [sites, setSites] = useState<readonly KnownSite[]>([]);
  useEffect(() => {
    let left = false;
    const load = async () => {
      const { listLooks, listSites } = window.applycalm;
      const [looks, agreed] = await Promise.all([listLooks(), listSites()]);
      if (!left) setSites(knownSites(looks, agreed));
    };
    // The address field opens every site, so the steps work all the same without them.
    load().catch((error: unknown) => window.reportError(error));
    return () => {
      left = true;
    };
  }, []);
  return sites;
}

const opens = ({ host, search }: KnownSite): Promise<boolean> =>
  search === null
    ? window.applycalm.openPage(host)
    : window.applycalm.openLookJob({ search, job: null, place: null });

function Sites() {
  const { t } = useTranslation();
  const sites = useKnownSites();
  const [failed, setFailed] = useState<"page" | "look">();
  if (sites.length === 0) return null;
  const open = (site: KnownSite) => {
    const problem = site.search === null ? "page" : "look";
    opens(site).then(
      (opened) => setFailed(opened ? undefined : problem),
      (error: unknown) => {
        window.reportError(error);
        setFailed(problem);
      },
    );
  };
  return (
    <div className="mt-2 flex flex-col gap-2">
      <ul aria-label={t("findJobs.state.sites")} className="flex flex-wrap gap-2">
        {sites.map((site) => (
          <li key={site.host} className="max-w-full">
            <Button size="small" icon={Globe} className="max-w-full" onClick={() => open(site)}>
              <bdi className="min-w-0 truncate">{site.host}</bdi>
            </Button>
          </li>
        ))}
      </ul>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {failed === "page" ? t("findJobs.state.openFailed") : t("findJobs.look.openFailed")}
        </p>
      ) : null}
    </div>
  );
}

/** The steps to the list of the search `list`, with the cursor in the browser's address field. */
export function NewSteps({ list }: { readonly list: string }) {
  const { t } = useTranslation();
  // The browser says itself when it does not answer.
  const state = tabWithPage(useTabState(window.reportError));
  useEffect(() => {
    document.querySelector<HTMLElement>("[data-part=browser] [data-part=address]")?.focus();
  }, []);
  return (
    <section aria-labelledby="find-steps" className="flex flex-col gap-4">
      <h2 id="find-steps" className="text-heading font-medium">
        {t("findJobs.state.newTitle")}
      </h2>
      <ol className="flex list-decimal flex-col gap-3 ps-6 text-body marker:text-ink-muted">
        <li className="ps-1">
          {t("findJobs.state.newSite")}
          <Sites />
        </li>
        <li className="ps-1">{t("findJobs.state.newList")}</li>
        <li className="ps-1">
          <p>{t("findJobs.state.newPress")}</p>
          <FindHereStep state={state} list={list} />
        </li>
      </ol>
    </section>
  );
}
