// The tools that read the person's CVs and propose one for the job (ARCHITECTURE §3.6, §7 step 2).
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { CvNotFound, StoredCv } from "@applycalm/core/cvs";
import {
  CvProposal,
  cvsForAgent,
  FitAnswered,
  FitOpen,
  JobNotRecorded,
  NoRouteYet,
  proposeCv,
  SiteNotConfirmed,
} from "@applycalm/core/fit";
import { SiteAskOpen } from "@applycalm/core/runs";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

/** A CV as the agent reads it: what it shows, and when an application last used it. */
const AgentCv = StoredCv.mapFields(
  ({ template: _template, updatedAt: _updated, ...fields }) => fields,
);

// It reads only, so Codex runs it without asking.
const ResumeList = Tool.make("ac_resume_list", {
  description:
    "The person's CVs: each one's id, name, language, title and summary, the ids of the profile entries it shows in its order, and when an application last used it. An entry the person keeps out of CVs is left out. Read the entries themselves with ac_experience_search.",
  parameters: Tool.EmptyParams,
  success: Schema.Struct({ cvs: Schema.Array(AgentCv) }),
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

// It asks the person, so it is not read-only. The person's choice, not this call, sets the CV.
const ResumePropose = Tool.make("ac_resume_propose", {
  description:
    "Propose the CV from ac_resume_list that fits this job best, by its id. Give one to six reasons, each one short line in the person's language, such as the job's requirements it covers and that it is in the posting's language. Give the fit too: the strengths of the person's profile that match the job and its real gaps, each one short line in the person's language, at most 12 of each. Leave the CV out of the fit. Give newGap only when the task asks for it. ApplyCalm shows the person a card with your reasons and the fit, and answers at once: end your turn then. The person keeps your CV or picks another, and their choice starts your next turn. Fails on an id that is none of the person's CVs, before the job or its route is kept, before the person confirmed the employer's site, while the person has a site question or a CV choice to answer, and once the person answered the CV card.",
  parameters: CvProposal,
  success: Schema.Struct({ asked: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const ResumeToolkit = Toolkit.make(ResumeList, ResumePropose);

const ASKED: { readonly asked: true } = { asked: true };

const NO_JOB = "The job is not kept yet, so no CV is proposed. End your turn.";
const NO_CV = "That id is none of the person's CVs. Read them with ac_resume_list.";
const NO_ROUTE = "How the person applies is not kept yet, so no CV is proposed. End your turn.";
const NO_SITE =
  "The person has not confirmed the employer's site, so no CV is proposed. End your turn.";
const ANSWERED = "The person already answered the CV card for this job. End your turn.";
const WAITING =
  "The person has a question to answer first. End your turn: their answer starts the next one.";

/** A refusal the agent can act on, in words for it. Any other failure, such as a lost run, is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof JobNotRecorded) return Effect.fail({ message: NO_JOB });
  if (error instanceof CvNotFound) return Effect.fail({ message: NO_CV });
  if (error instanceof NoRouteYet) return Effect.fail({ message: NO_ROUTE });
  if (error instanceof SiteNotConfirmed) return Effect.fail({ message: NO_SITE });
  if (error instanceof FitOpen || error instanceof SiteAskOpen)
    return Effect.fail({ message: WAITING });
  if (error instanceof FitAnswered) return Effect.fail({ message: ANSWERED });
  return Effect.die(error);
};

/**
 * The handlers for run `run`, on the SQLite file the server opened. A run that is gone is a defect,
 * since the server lives only as long as its run.
 */
export const resumeHandlers = (run: number) =>
  ResumeToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const kept = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(Effect.provideService(SqlClient.SqlClient, sql));
      return {
        ac_resume_list: () =>
          kept(cvsForAgent).pipe(
            Effect.map((cvs) => ({ cvs })),
            Effect.orDie,
          ),
        ac_resume_propose: (proposal) =>
          kept(proposeCv(run, proposal)).pipe(Effect.as(ASKED), Effect.catch(refusal)),
      };
    }),
  );
