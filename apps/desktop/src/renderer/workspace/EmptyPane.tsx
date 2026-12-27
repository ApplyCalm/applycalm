// What the browser pane says while its tab has no page, and the button that opens the next one: the
// job's, or its form's (DESIGN.md, the browser pane).
import { Button } from "@applycalm/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { JobPagePress } from "../../shared/sent-form.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { NoPage } from "./BrowserPane.tsx";
import { type JobPages, nextPage } from "./next-page.ts";
import { NotOpened, OpenFormPage, OpensPage } from "./ReadyActions.tsx";

/** A line under what the pane says in the page's place. */
export const LINE = "max-w-80 px-4 text-center text-small text-balance";

/** Whether the open application waits in the line, whose turn is what opens its page. */
function useWaits(application: string | undefined): boolean {
  const { line } = useFrameData();
  return line?.entries.some((one) => one.application === application) ?? false;
}

interface HandBackProps {
  readonly application: string;
  readonly onTrouble: () => void;
}

/** The button the pane's words name, which has the agent work on in the first tab. */
export function HandBack({ application, onTrouble }: HandBackProps) {
  const { t } = useTranslation();
  return (
    <Button onClick={() => void window.applycalm.handBack(application).catch(onTrouble)}>
      {t("browser.handBack")}
    </Button>
  );
}

/** Opens the job's page in the tab on show. */
function OpenJobPage({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"opening" | JobPagePress>();
  const press = async () => {
    setState("opening");
    try {
      setState(await window.applycalm.openJobPage(application));
    } catch (error) {
      // The words under the button say so. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return (
    <>
      <OpensPage
        name={t("browser.openJob")}
        opening={state === "opening"}
        onPress={() => void press()}
      />
      {state === "failed" || state === "notPublic" ? (
        <NotOpened>
          {state === "failed" ? t("ready.openFailed") : t("browser.jobNotPublic")}
        </NotOpened>
      ) : null}
    </>
  );
}

export interface EmptyPaneProps {
  readonly application: string | undefined;
  /** What the application has to open, or none with no job yet. */
  readonly opens: JobPages | undefined;
  /** The application whose form Hand back has the agent fill, if it does. */
  readonly fills: string | undefined;
  /** Whether the tab on show is the agent's. */
  readonly first: boolean;
  readonly onTrouble: () => void;
}

/** What the pane says while its tab has no page. */
export function EmptyPane({ application, opens, fills, first, onTrouble }: EmptyPaneProps) {
  const { t } = useTranslation();
  // The agent opens nothing in a tab of the person's own.
  const waits = useWaits(application) && first;
  const next = waits ? undefined : nextPage(opens, first);
  if (!waits && fills === undefined && next === undefined) {
    // Under an agent about to open its page, and until the application is read, it says that alone.
    const theirs = application === undefined || (opens !== undefined && !(opens.busy && first));
    if (!theirs) return <NoPage />;
    return (
      <NoPage text={t("browser.noPage")}>
        <p className={LINE}>{t("browser.typeAbove")}</p>
      </NoPage>
    );
  }
  return (
    <NoPage text={t("browser.noPage")}>
      {waits ? <p className={LINE}>{t("browser.opensOnTurn")}</p> : null}
      {fills === undefined ? null : <p className={LINE}>{t("browser.closedRefill")}</p>}
      {fills !== undefined && next === "form" ? (
        <p className={LINE}>{t("browser.closedYourself")}</p>
      ) : null}
      {fills === undefined && next === undefined ? null : (
        <div className="mt-2 flex flex-wrap justify-center gap-2 px-4">
          {fills === undefined ? null : <HandBack application={fills} onTrouble={onTrouble} />}
          {next === "form" ? <OpenFormPage /> : null}
          {next === "job" && application !== undefined ? (
            <OpenJobPage application={application} />
          ) : null}
        </div>
      )}
    </NoPage>
  );
}
