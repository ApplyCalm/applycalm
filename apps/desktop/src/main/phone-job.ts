// The short view of an application that a phone gets: `getJob` of the page, cut down to what the
// phone's cards need. Which card waits is asked of the workspace, as every other part of the app
// asks it.
import { attentionOf } from "@applycalm/core/attention";
import { waitingFit } from "@applycalm/core/fit";
import { needsHandBack, pageWaitsAfter } from "@applycalm/core/page-waits";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { waitingQuestions } from "@applycalm/core/questions";
import { runsOf, waitingAsk } from "@applycalm/core/runs";
import { waitingTailoring } from "@applycalm/core/tailor";
import { askedTailoring } from "@applycalm/core/tailor-ask";
import { Effect } from "effect";
import type { FeedEvent, JobView } from "../shared/job.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import type { Workspace } from "./workspace.ts";

const NO_CARDS = {
  waits: null,
  questions: [],
  site: undefined,
  fit: false,
  tailoring: false,
  off: [],
} as const;

/** The cards of `application` that wait on the person now. One out of work has none. */
const cardsOf = (application: number) =>
  Effect.gen(function* () {
    const attention = yield* attentionOf(application);
    if (attention === undefined) return NO_CARDS;
    return {
      waits: attention.kind,
      questions: yield* waitingQuestions(application),
      site: (yield* waitingAsk(application))?.ask,
      fit: (yield* waitingFit(application)) !== undefined,
      tailoring: (yield* waitingTailoring(application)) !== undefined,
      off: (yield* askedTailoring(application))?.dropped ?? [],
    };
  });
type Cards = Effect.Success<ReturnType<typeof cardsOf>>;

type Of<K extends FeedEvent["kind"]> = Extract<FeedEvent, { kind: K }>;

const isOf =
  <K extends FeedEvent["kind"]>(...kinds: readonly K[]) =>
  (event: FeedEvent): event is Of<K> =>
    kinds.some((kind) => kind === event.kind);

function siteCard(events: readonly FeedEvent[], waiting: Cards["site"]): PhoneJob["site"] {
  // The page's view says which form is on Ashby, which the stored question does not.
  const ask = events.findLast(isOf("site"));
  if (waiting === undefined || ask?.at !== waiting.at) return null;
  const { address, domain, at, board, framed, ashby } = ask;
  return {
    address,
    domain,
    asked: at,
    ...(board ? { board } : {}),
    ...(framed ? { framed } : {}),
    ...(ashby ? { ashby } : {}),
  };
}

function fitCard(view: JobView, events: readonly FeedEvent[]): PhoneJob["fit"] {
  const proposal = events.findLast(isOf("fit"));
  if (proposal === undefined) return null;
  return {
    proposed: String(proposal.cv),
    reasons: proposal.reasons,
    strengths: view.fit?.strengths ?? [],
    gaps: view.fit?.gaps ?? [],
    // As the page has it for a job an earlier build recorded.
    language: view.language ?? "en",
    cvs: view.cvs.flatMap(({ id, name, language, title, removed }) =>
      removed ? [] : [{ id, name, language, title }],
    ),
  };
}

/** Each change before and after. The lines that stay as they were are left out. */
function changesCard({ tailored }: JobView, off: readonly number[]): PhoneJob["cvChanges"] {
  if (tailored?.revision === undefined) return null;
  const { revision, language } = tailored;
  const sections = tailored.sections.flatMap(({ heading, lines }) => {
    const changed = lines.flatMap(({ change, ...line }) => (change ? [{ ...line, change }] : []));
    return changed.length === 0 ? [] : [{ heading, lines: changed }];
  });
  return { revision, language, sections, off };
}

/**
 * Whether the person took the tab of `application`, so only their Hand back goes on. After Stop,
 * which gives them the tab too, the page has Try again.
 */
const tookTab = (application: number) =>
  Effect.map(runsOf(application), (runs) => {
    const last = runs.at(-1);
    const stopped = last?.events.some(
      (event) => event.kind === "ended" && event.reason === "byPerson",
    );
    return needsHandBack(last) && stopped !== true;
  });

/** The rules of the page's Try again, which starts nothing while the page waits for the person. */
function retryOf(view: JobView, taken: boolean): PhoneJob["retry"] {
  const { agent, application, turnDue, runs } = view;
  const noLink = application.sourceUrl === null;
  if (!turnDue || pageWaitsAfter(runs) || taken) return null;
  if (noLink && linkOnly(agent)) return null;
  return { searchModel: noLink && (agent.openCode || agent.cli) ? agent.model : null };
}

function endedOf(last: FeedEvent | undefined): PhoneJob["ended"] {
  if (last?.kind !== "ended") return null;
  return { reason: last.reason, ...(last.said === undefined ? {} : { said: last.said }) };
}

export async function phoneJob(workspace: Workspace, view: JobView): Promise<PhoneJob> {
  const { application, runs, turnId } = view;
  const cards = await workspace(cardsOf(Number(application.id)));
  const taken = await workspace(tookTab(Number(application.id)));
  const events = runs.flatMap((run) => run.events);
  const busy = view.working || view.goingOn;
  return {
    application: application.id,
    company: application.company,
    role: application.role,
    waits: cards.waits,
    busy,
    turn: (view.working ? turnId : undefined) ?? null,
    retry: busy ? null : retryOf(view, taken),
    questions: cards.questions.map(
      ({ number, question, draft, saveable, yesNo, original, options }) => ({
        number,
        question,
        draft,
        saveable,
        ...(yesNo ? { yesNo } : {}),
        ...(original === undefined ? {} : { original }),
        ...(options === undefined ? {} : { options }),
      }),
    ),
    site: siteCard(events, cards.site),
    fit: cards.fit ? fitCard(view, events) : null,
    cvChanges: cards.tailoring ? changesCard(view, cards.off) : null,
    ended: endedOf(runs.at(-1)?.events.at(-1)),
    cvSaved: events.findLast(isOf("tailor", "tailorApproved"))?.kind === "tailorApproved",
  };
}
