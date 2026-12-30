// One application on Your turn, with the card of its Workspace that waits and what that card can do
// there. It has no message box, so whatever needs more leads to the application.
import { Icon } from "@applycalm/ui";
import { AppWindow, LoaderCircle } from "lucide-react";
import { type ReactNode, useCallback, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOpenDialogs, DialogOpenContext } from "../frame/covered.ts";
import type { TurnKind, WaitingJob } from "../frame/waiting-now.ts";
import type { Application, FeedItem } from "../preview/model.ts";
import type { SettingsState } from "../use-settings.ts";
import { ApprovalCard } from "../workspace/ApprovalCard.tsx";
import { AttachmentPreview } from "../workspace/AttachmentPreview.tsx";
import { CARD, ReadyCard } from "../workspace/Cards.tsx";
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
import type { SiteAnswers } from "./use-site-answers.ts";
import { cardsOf } from "./waiting-cards.ts";

interface TurnJobProps {
  readonly row: WaitingJob;
  readonly kind: Exclude<TurnKind, "rest">;
  readonly state: SettingsState;
  readonly opens: Opens;
  readonly answers: Pick<SiteAnswers, "onCard" | "note">;
  /** Its page is open beside the list. */
  readonly open?: boolean;
  /** Its questions that another card of the page asks, by their numbers. */
  readonly hides?: ReadonlySet<number> | undefined;
  /** What stands under the card of one of its questions. */
  readonly beside?: ((question: number) => ReactNode) | undefined;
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

type On = Pick<TurnJobProps, "row" | "opens" | "answers">;

/** The answers of the cards, each with a line that says it was kept, as its card goes at once. */
function answersOn(
  { answerQuestion, answerChoice, leaveBlank, answerApproval }: RunActions,
  { row, answers }: On,
) {
  const said = () => answers.note(row, "answered");
  return {
    answerSite: (answer) => answers.onCard(row, answer),
    answerQuestion: async (...given) => {
      const refused = await answerQuestion(...given);
      if (refused === undefined) said();
      return refused;
    },
    answerChoice: (...given) => answerChoice(...given).then(said),
    leaveBlank: (number) => leaveBlank(number).then(() => answers.note(row, "leftBlank")),
    ...(answerApproval && {
      answerApproval: async (given) => {
        const taken = await answerApproval(given);
        answers.note(row, taken ? "answered" : "late");
        return taken;
      },
    }),
  } satisfies Partial<RunActions>;
}

/**
 * The card's actions, where a form opens in the Workspace: the person reads and submits it there,
 * beside all the agent did.
 */
function onTurn(actions: RunActions, on: On): RunActions {
  const { row, opens } = on;
  return {
    ...actions,
    ...answersOn(actions, on),
    away: true,
    openAskedSite: (card) => opens.address({ application: row.id, ...card }),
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

/** What tells a card from the others of its application. Two can come within the same moment. */
function cardKey(item: FeedItem): string {
  if (item.kind === "question" && item.number !== undefined) return `question ${item.number}`;
  if (item.kind === "approval" && item.waiting !== undefined)
    return `approval ${item.waiting.run}:${item.waiting.number}`;
  return `${item.kind} ${item.at.toISOString()}`;
}

/** In the card's place while the application is read. */
export function Reading() {
  const { t } = useTranslation();
  return (
    <p role="status" className={`${CARD} flex items-center gap-2 text-body text-ink-muted`}>
      <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      {t("turn.reading")}
    </p>
  );
}

interface CardsProps extends Pick<TurnJobProps, "row" | "kind" | "hides" | "beside"> {
  readonly application: Application | undefined;
  readonly failed: boolean;
}

function Cards({ row, kind, application, failed, hides, beside }: CardsProps) {
  const { t } = useTranslation();
  if (application === undefined && !failed) return <Reading />;
  const { due, cards } =
    failed || application === undefined ? UNREAD : cardsOf(application, kind, hides);
  if (cards.length === 0)
    return !due ? null : (
      <p role={failed ? "alert" : undefined} className="text-body text-ink-muted">
        {t("turn.unread")}
      </p>
    );
  return (
    <WaitingNow value={waitingNow(cards)}>
      {cards.map((item) => (
        <div key={`${row.id} ${cardKey(item)}`} data-kept="">
          <Card item={item} />
          {item.kind === "question" && item.number !== undefined ? beside?.(item.number) : null}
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

export function TurnJob(props: TurnJobProps) {
  const { row, kind, state, opens, answers, open = false, hides, beside } = props;
  const { id } = row;
  const heading = useId();
  const job = useJob(id, state.settings);
  const { view, activity, reload, attach, off } = job;
  const application = useLiveApplication(job, state.settings);
  const preview = useAttachmentDialogs();
  const dialogs = useOpenDialogs();
  const twoModels = useTwoModels(view, state.settings);
  const live = useRunActionsFor(id, view, false, { attach, off, open: preview.open });
  const actions = useMemo(() => onTurn(live, { row, opens, answers }), [live, row, opens, answers]);
  const review = useMemo(() => reviewOf(view), [view]);
  const { note } = answers;
  const approved = useCallback(() => note(row, "approved"), [note, row]);
  const keep = useCvKeepOf(id, review, reload, approved);
  return (
    <RunActionsContext value={actions}>
      <CvKeepContext value={keep}>
        <DraftOwnerContext value={id}>
          <DialogOpenContext value={dialogs.opens}>
            <TwoModelsContext value={twoModels}>
              <Comparing key={id} application={id}>
                <article
                  aria-labelledby={heading}
                  aria-current={open ? "true" : undefined}
                  tabIndex={-1}
                  data-part="turn-job"
                  data-application={id}
                  data-kept=""
                  className={`flex flex-col gap-3 rounded-card outline-none ${open ? "bg-lit ring-8 ring-lit" : ""}`}
                >
                  <Whose row={row} id={heading} />
                  <Cards
                    {...{ row, kind, application, hides, beside }}
                    failed={activity !== undefined}
                  />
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
