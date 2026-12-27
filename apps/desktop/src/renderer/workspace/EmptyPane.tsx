// What the browser pane says while its tab has no page, and the button that opens the next one: the
// job's, or its form's (DESIGN.md, the browser pane).
import { Button } from "@applycalm/ui";
import { AppWindow } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { NoPage } from "./BrowserPane.tsx";
import { type JobPages, nextPage } from "./next-page.ts";
import { OpenFormPage } from "./ReadyActions.tsx";

/** A line under what the pane says in the page's place. */
export const LINE = "max-w-80 px-4 text-center text-small text-balance";

/** Whether the open application waits in the line, whose turn is what opens its page. */
function useWaits(application: string | undefined): boolean {
  const { line } = useFrameData();
  return line?.entries.some((one) => one.application === application) ?? false;
}

/** The button the pane's words name, which has the agent work on in the first tab. */
export function HandBack({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  return (
    <Button onClick={() => void window.applycalm.handBack(application)}>
      {t("browser.handBack")}
    </Button>
  );
}

/** Opens the job's page in the tab on show, as an address the person types there does. */
function OpenJobPage({ job }: { readonly job: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"opening" | "failed">();
  const press = async () => {
    setState("opening");
    try {
      setState((await window.applycalm.openPage(job)) ? undefined : "failed");
    } catch (error) {
      // The words under the button say so. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  const opening = state === "opening";
  return (
    <>
      <Button
        icon={AppWindow}
        aria-busy={opening}
        aria-disabled={opening}
        onClick={opening ? undefined : () => void press()}
      >
        {t("browser.openJob")}
      </Button>
      {state === "failed" ? (
        <p role="alert" className="basis-full text-center text-small text-danger">
          {t("ready.openFailed")}
        </p>
      ) : null}
    </>
  );
}

export interface EmptyPaneProps {
  readonly application: string | undefined;
  /** What the application has to open, or none with no job yet. */
  readonly opens: JobPages | undefined;
  /** Whether the Hand back on show has the agent fill the form. */
  readonly refills: boolean;
  /** Whether the tab on show is the agent's. */
  readonly first: boolean;
}

/** What the pane says while its tab has no page. */
export function EmptyPane({ application, opens, refills, first }: EmptyPaneProps) {
  const { t } = useTranslation();
  // The agent opens nothing in a tab of the person's own.
  const waits = useWaits(application) && first;
  const fills = refills && first && !waits ? application : undefined;
  const next = waits ? undefined : nextPage(opens, first);
  if (!waits && fills === undefined && next === undefined) return <NoPage />;
  return (
    <NoPage text={t("browser.noPage")}>
      {waits ? <p className={LINE}>{t("browser.opensOnTurn")}</p> : null}
      {fills === undefined ? null : <p className={LINE}>{t("browser.closedRefill")}</p>}
      <div className="mt-2 flex flex-wrap justify-center gap-2 px-4">
        {fills === undefined ? null : <HandBack application={fills} />}
        {next === "form" ? <OpenFormPage /> : null}
        {typeof next === "object" ? <OpenJobPage job={next.job} /> : null}
      </div>
    </NoPage>
  );
}
