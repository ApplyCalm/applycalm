import { Menu } from "@base-ui/react/menu";
import {
  Check,
  ChevronDown,
  CircleCheck,
  FileCheck,
  FilePen,
  MessageCircleQuestion,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Application, Status } from "../preview/model.ts";
import { Button, Dot, FOCUS, Icon, SidebarButton } from "@applycalm/ui";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { PostingMark } from "../applications/PostingMark.tsx";
import { useCvKeep } from "./cv-keep.ts";
import { Facts } from "./Facts.tsx";
import { useFitPick, useRunActions } from "./run-actions.ts";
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
  return (
    <Menu.Root>
      <Menu.Trigger
        data-part="status"
        className={`-ms-2 inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-body hover:bg-sunken ${FOCUS}`}
      >
        <span className="sr-only">{t("workspace.status")}</span>
        <Icon icon={mark.icon} className={mark.tone} />
        {statusWord(t, status)}
        <Icon icon={ChevronDown} className="text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" className="z-30">
          {/* In line with the header's words, so that its rows stand clear of the turn rail. */}
          <Menu.Popup className="ms-2 mt-1 min-w-48 rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
            <Menu.Group>
              <Menu.GroupLabel className="px-2 pt-2 pb-1 text-small text-ink-muted">
                {t("workspace.moveTo")}
              </Menu.GroupLabel>
              <Menu.RadioGroup
                value={status}
                onValueChange={(value: unknown) => {
                  const chosen = STATUSES.find((choice) => choice === value);
                  if (chosen !== undefined) onMove?.(chosen);
                }}
              >
                {STATUSES.map((choice) => (
                  <Menu.RadioItem
                    key={choice}
                    value={choice}
                    closeOnClick
                    className="flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken"
                  >
                    <Icon icon={statusMark(choice).icon} className={statusMark(choice).tone} />
                    <span className="flex-1">{statusWord(t, choice)}</span>
                    <Menu.RadioItemIndicator>
                      <Icon icon={Check} />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Tailor and fill while the fit card waits, with the CV picked on the card. */
function TailorAction({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const card = application.feed.findLast((item) => item.kind === "fit");
  const [chosen] = useFitPick(card?.kind === "fit" ? card.cv : "");
  return (
    <Button
      kind="main"
      icon={FilePen}
      onClick={actions === undefined ? undefined : () => actions.chooseCv(chosen)}
    >
      {t("fit.tailor")}
    </Button>
  );
}

/** Approve CV while the tailored CV waits, with the changes kept on its card. */
function ApproveAction() {
  const { t } = useTranslation();
  const live = useCvKeep();
  return (
    <Button kind="main" icon={FileCheck} onClick={live?.approve} disabled={live?.saving === true}>
      {t("workspace.approveCv")}
    </Button>
  );
}

/**
 * The one main action the application's state asks for, or none while the agent works, or once
 * the posting closed before the person applied.
 */
function MainAction({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  // The employer's site is confirmed in its card only, beside the address it names, and a form
  // the agent handed over goes on in the browser, with Hand back beside the driving mark.
  const elsewhere = application.waiting === "site" || application.waiting === "form";
  if (application.waiting === undefined || elsewhere || closedBeforeApplying(application))
    return null;
  if (application.waiting === "ready")
    return (
      <Button kind="main" icon={CircleCheck} onClick={() => actions?.move("applied")}>
        {t("workspace.markApplied")}
      </Button>
    );
  if (application.waiting === "cvChanges") return <ApproveAction />;
  if (application.waiting === "question")
    return (
      <Button
        kind="main"
        icon={MessageCircleQuestion}
        onClick={() =>
          document
            .querySelector<HTMLElement>('[data-part="answer"] :is(textarea, [data-choice])')
            ?.focus()
        }
      >
        {t("workspace.goToQuestion")}
      </Button>
    );
  return <TailorAction application={application} />;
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

/** The open application's header: role, company and site, status, main action and facts. */
export function AgentHeader({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <header className="flex flex-col gap-3 border-b border-line px-4 pt-3 pb-4">
      <div className="flex items-start gap-2">
        <SidebarButton />
        <div className="min-w-0 flex-1">
          {/* One line, cut with an ellipsis and told whole by its tooltip, in the direction of
              its own words, as T3 Code's title. The row keeps its start on the header's line. */}
          <div className="flex">
            <h1
              dir="auto"
              title={application.role}
              className="min-w-0 truncate text-title leading-snug font-semibold"
            >
              {application.role}
            </h1>
          </div>
          <CompanyLine
            company={application.company}
            {...(application.site === undefined ? {} : { site: application.site })}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <StatusMenu status={application.status} onMove={actions?.move} />
          {application.ownSetup === true ? (
            <span
              data-part="own-setup-badge"
              className="rounded-control border border-line bg-sunken px-2 py-0.5 text-small text-ink-muted"
            >
              {t("workspace.ownSetup")}
            </span>
          ) : null}
          {closedBeforeApplying(application) ? <PostingMark /> : null}
        </div>
        <MainAction application={application} />
      </div>
      <Facts application={application} />
    </header>
  );
}
