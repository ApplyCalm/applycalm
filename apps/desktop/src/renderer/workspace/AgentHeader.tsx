import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Application, Status } from "../preview/model.ts";
import { Button, Dot, Icon, NumberKept, SearchPicker, SidebarButton } from "@applycalm/ui";
import { pickerWords } from "../picker-words.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import { PostingMark } from "../applications/PostingMark.tsx";
import { Crumbs } from "../applications/Crumbs.tsx";
import { Facts } from "./Facts.tsx";
import { GoToQuestion } from "./GoToQuestion.tsx";
import { useRunActions } from "./run-actions.ts";
import { SideChatButton } from "./SideChatButton.tsx";
import { STATUSES, statusMark, statusWord } from "./words.ts";

interface StatusMenuProps {
  readonly status: Status;
  /** Moves the application to the status the person chose. A drawing's menu moves nothing. */
  readonly onMove?: ((status: Status) => void) | undefined;
}

/** The current status, which opens "Move to", the menu of every status (from Huntr). */
export function StatusMenu({ status, onMove }: StatusMenuProps) {
  const { t } = useTranslation();
  const mark = statusMark(status);
  const choices = STATUSES.map((choice) => ({
    value: choice,
    label: statusWord(t, choice),
    mark: <Icon icon={statusMark(choice).icon} className={statusMark(choice).tone} />,
  }));
  const move = (value: string) => {
    const chosen = STATUSES.find((choice) => choice === value);
    if (chosen !== undefined) onMove?.(chosen);
  };
  return (
    <SearchPicker
      part="status"
      label={t("workspace.status")}
      triggerClass="-ms-2 inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-body hover:bg-lit"
      trigger={
        <>
          <Icon icon={mark.icon} className={mark.tone} />
          {statusWord(t, status)}
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </>
      }
      groups={[{ label: t("workspace.moveTo"), choices, selected: status, onPick: move }]}
      words={pickerWords(t)}
      side="bottom"
      align="start"
      // In line with the header's words, so that its rows stand clear of the turn rail.
      popupClass="ms-2 min-w-48"
    />
  );
}

/**
 * The header's action for the state the application is in, or none. A step that waits on a card
 * is taken on that card only, as T3 Code keeps a pending approval's buttons on its timeline row.
 * Mark as applied waits here as a plain button while the form waits for the person's Submit, and
 * leads once one may have been sent.
 */
function MainAction({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  if (closedBeforeApplying(application)) return null;
  // The line of a form the person sent offers it where they read what happened.
  const offered = application.feed.some((item) => item.kind === "maybeSent" && item.asks === true);
  const filled = application.waiting === "ready" || application.waiting === "refill";
  if (filled && atWork(application.status) && !offered) {
    // Once a form may have been sent, the ready card leads no more, so this is the next step.
    const sent = application.feed.findLast((item) => item.kind === "ready")?.sent === "maybe";
    return (
      <Button kind={sent ? "main" : "quiet"} onClick={() => actions?.move("applied")}>
        {t("workspace.markApplied")}
      </Button>
    );
  }
  return application.waiting === "question" ? <GoToQuestion application={application.id} /> : null;
}

/** The company and the employer's site under the role, each once the agent has found it. */
function CompanyLine({ company, site }: { readonly company: string; readonly site?: string }) {
  if (company === "" && site === undefined) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
      {company === "" ? null : <bdi>{company}</bdi>}
      {company === "" || site === undefined ? null : <Dot />}
      {site === undefined ? null : <bdi dir="ltr">{site}</bdi>}
    </p>
  );
}

/** Says that the agent runs with the person's own tools and skills. */
function OwnSetupBadge() {
  const { t } = useTranslation();
  return (
    <span
      data-part="own-setup-badge"
      className="rounded-control border border-line bg-sunken px-2 py-0.5 text-small text-ink-muted"
    >
      {t("workspace.ownSetup")}
    </span>
  );
}

/** The open application's header: role, company and site, status, main action and facts. */
export function AgentHeader({
  application,
  retry,
}: {
  readonly application: Application;
  readonly retry?: ReactNode;
}) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <header className="flex flex-col gap-3 border-b border-line px-4 pt-3 pb-4">
      <div className="flex items-start gap-2">
        <SidebarButton />
        <div className="min-w-0 flex-1">
          <Crumbs {...application} />
          {/* One line, cut with an ellipsis and told whole by its tooltip, in the direction of
              its own words, as T3 Code's title. The row keeps its start on the header's line. */}
          <div className="flex">
            <h1
              dir="auto"
              title={application.role}
              className="min-w-0 truncate text-title leading-snug font-semibold"
            >
              <NumberKept text={application.role} />
            </h1>
          </div>
          <CompanyLine
            company={application.company}
            {...(application.site === undefined ? {} : { site: application.site })}
          />
          {retry ? (
            <p role="alert" className="text-small text-danger">
              {t("workspace.refreshFailed")}
            </p>
          ) : null}
        </div>
        {retry}
        <SideChatButton application={application.id} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <StatusMenu status={application.status} onMove={actions?.move} />
          {application.ownSetup === true ? <OwnSetupBadge /> : null}
          {closedBeforeApplying(application) ? <PostingMark /> : null}
        </div>
        <MainAction application={application} />
      </div>
      <Facts application={application} />
    </header>
  );
}
