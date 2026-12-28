// One application on Your turn, with the card of its Workspace that waits and what that card can do
// there. It has no message box, so whatever needs more leads to the application.
import { AppWindow } from "lucide-react";
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOpenDialogs, DialogOpenContext } from "../frame/covered.ts";
import type { TurnKind, WaitingJob } from "../frame/waiting-now.ts";
import type { Application, FeedItem } from "../preview/model.ts";
import type { SettingsState } from "../use-settings.ts";
import { ApprovalCard } from "../workspace/ApprovalCard.tsx";
import { AttachmentPreview } from "../workspace/AttachmentPreview.tsx";
import { ReadyCard } from "../workspace/Cards.tsx";
import { Comparing } from "../workspace/CompareCvs.tsx";
import { CvChanges } from "../workspace/CvChanges.tsx";
import { CvKeepContext, useCvKeepOf } from "../workspace/cv-keep.ts";
import { DraftOwnerContext } from "../workspace/kept.ts";
import { useRunActionsFor } from "../workspace/live-actions.ts";
import { reviewOf, useJob, useLiveApplication } from "../workspace/LiveWorkspace.tsx";
import { EmailDraftCard, PackCard } from "../workspace/PackCards.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { QuestionCard } from "../workspace/QuestionCard.tsx";
import { type RunActions, RunActionsContext } from "../workspace/run-actions.ts";
import { SiteCard } from "../workspace/SiteCard.tsx";
import { TwoModelsContext, useTwoModels } from "../workspace/two-models.ts";
import { WaitingNow, waitingNow } from "../workspace/use-approval-answer.ts";
import { useAttachmentDialogs } from "../workspace/use-attachment-dialogs.ts";
import type { Opens } from "./use-opens.ts";
import { cardsOf } from "./waiting-cards.ts";

interface TurnJobProps {
  readonly row: WaitingJob;
  readonly kind: Exclude<TurnKind, "rest">;
  readonly state: SettingsState;
  readonly opens: Opens;
}

function Card({ item }: { readonly item: FeedItem }) {
  if (item.kind === "site") return <SiteCard item={item} />;
  if (item.kind === "cv") return <CvChanges item={item} />;
  if (item.kind === "question") return <QuestionCard item={item} />;
  if (item.kind === "approval") return <ApprovalCard item={item} />;
  if (item.kind === "pack") return <PackCard item={item} />;
  if (item.kind === "emailDraft") return <EmailDraftCard item={item} />;
  return item.kind === "ready" ? <ReadyCard item={item} /> : null;
}

/**
 * The card's actions, where a form opens in the Workspace: the person reads and submits it there,
 * beside all the agent did.
 */
function onTurn(
  actions: RunActions,
  { row, opens }: Pick<TurnJobProps, "row" | "opens">,
): RunActions {
  return {
    ...actions,
    openAskedSite: () => opens.address(row),
    reviewForm: async () => {
      opens.form(row);
      // The Workspace shows the form's tab as it opens, and has this button for a tab that is gone.
      await actions.reviewForm();
      return true;
    },
    openForm: () => {
      opens.form(row);
      return actions.openForm();
    },
  };
}

/** An application that can't be read has no card, and its row may still be due. */
const UNREAD = { due: true, cards: [] };

interface CardsProps extends Pick<TurnJobProps, "row" | "kind"> {
  readonly application: Application | undefined;
  readonly failed: boolean;
}

function Cards({ row, kind, application, failed }: CardsProps) {
  const { t } = useTranslation();
  if (application === undefined && !failed) return null;
  const { due, cards } = failed || application === undefined ? UNREAD : cardsOf(application, kind);
  if (cards.length === 0)
    return !due ? null : (
      <p role={failed ? "alert" : undefined} className="text-body text-ink-muted">
        {t("turn.unread")}
      </p>
    );
  return (
    <WaitingNow value={waitingNow(cards)}>
      {cards.map((item) => (
        <div key={`${row.id} ${item.kind} ${item.at.toISOString()}`} data-kept="">
          <Card item={item} />
        </div>
      ))}
    </WaitingNow>
  );
}

/** Whose card it is, and the way to all of the application. */
function Whose({ row, id }: { readonly row: WaitingJob; readonly id: string }) {
  const { t } = useTranslation();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h3 id={id} className="min-w-0 text-body font-medium wrap-anywhere">
        <bdi>{row.role}</bdi>
        {row.company === "" ? null : (
          <span className="block text-small font-normal text-ink-muted">
            <bdi>{row.company}</bdi>
          </span>
        )}
      </h3>
      <PageLink icon={AppWindow} to={`workspace/${row.id}`} words={t("turn.openApplication")} />
    </header>
  );
}

export function TurnJob({ row, kind, state, opens }: TurnJobProps) {
  const { id } = row;
  const heading = useId();
  const job = useJob(id, state.settings);
  const { view, activity, reload, attach, off } = job;
  const application = useLiveApplication(job, state.settings);
  const preview = useAttachmentDialogs();
  const dialogs = useOpenDialogs();
  const twoModels = useTwoModels(view, state.settings);
  const live = useRunActionsFor(id, view, false, { attach, off, open: preview.open });
  const actions = useMemo(() => onTurn(live, { row, opens }), [live, row, opens]);
  const review = useMemo(() => reviewOf(view), [view]);
  const keep = useCvKeepOf(id, review, reload);
  return (
    <RunActionsContext value={actions}>
      <CvKeepContext value={keep}>
        <DraftOwnerContext value={id}>
          <DialogOpenContext value={dialogs.opens}>
            <TwoModelsContext value={twoModels}>
              <Comparing key={id} application={id}>
                <article
                  aria-labelledby={heading}
                  data-part="turn-job"
                  data-application={id}
                  data-kept=""
                  className="flex flex-col gap-3"
                >
                  <Whose row={row} id={heading} />
                  <Cards {...{ row, kind, application }} failed={activity !== undefined} />
                  {job.retry}
                </article>
              </Comparing>
            </TwoModelsContext>
          </DialogOpenContext>
          <AttachmentPreview preview={preview.shown} onClose={preview.close} />
        </DraftOwnerContext>
      </CvKeepContext>
    </RunActionsContext>
  );
}
