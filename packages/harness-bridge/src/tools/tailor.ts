// The tool through which the agent proposes changes to the CV the person chose for a job
// (ARCHITECTURE §3.6, §7 Tailoring). A change here is the owner's to read line by line (rule 28).
import {
  checkPatches,
  type EntryId,
  type Patch,
  type TailorableCv,
} from "@applycalm/resume-engine/patches";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

const text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const atMost = <S extends Schema.Top>(item: S, max: number) =>
  Schema.Array(item).check(Schema.isMaxLength(max));

const Cites = atMost(Schema.Int, 50).annotate({
  description: "The ids of the profile entries the change draws on.",
});

const ReplaceSummary = Schema.Struct({
  kind: Schema.Literal("replace_summary"),
  text: text(2000),
  cites: Cites,
});

const ReorderSkills = Schema.Struct({
  kind: Schema.Literal("reorder_skills"),
  skills: atMost(text(100), 200).annotate({
    description: "Every skill the CV lists, in the new order.",
  }),
  cites: Cites,
});

const RewriteBullet = Schema.Struct({
  kind: Schema.Literal("rewrite_bullet"),
  entry: Schema.Int,
  bullet: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
    description: "Which bullet of the entry, from 0, as the CV has it now.",
  }),
  text: text(1000),
  cites: Cites,
});

const Reason = Schema.Literals([
  "no_citation",
  "unknown_entry",
  "cites_other_entry",
  "no_such_bullet",
  "skills_changed",
  "empty_text",
  "conflicts",
]);

const ProposeDiff = Tool.make("ac_resume_propose_diff", {
  description:
    "Propose changes to the CV the person chose for this job: a new summary, the CV's skills in a new order, or one bullet rewritten. Each change cites the ids of the profile entries it draws on, and a rewritten bullet cites its own entry. Use only facts those entries hold, and never add one. Nothing changes yet: the person reads each change and keeps or drops it. Each call replaces your earlier changes, so send all of them each time. The answer gives the place in your list of each change accepted, and of each change rejected, with the reason. A rejected change never reaches the person.",
  parameters: Schema.Struct({
    patches: atMost(Schema.Union([ReplaceSummary, ReorderSkills, RewriteBullet]), 100),
  }),
  success: Schema.Struct({
    accepted: Schema.Array(Schema.Int),
    rejected: Schema.Array(Schema.Struct({ index: Schema.Int, reason: Reason })),
  }),
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const TailorToolkit = Toolkit.make(ProposeDiff);

/** One tailoring: the CV the agent changes, and where the changes that pass go. */
export interface TailorRun {
  /** The CV the person chose for the job, as it stands before any change. */
  readonly cv: TailorableCv;
  /** The ids of the profile's entries the CV may draw on. */
  readonly citable: ReadonlySet<EntryId>;
  /** Takes the changes of one call that passed the checks, in place of any call's before. */
  readonly propose: (patches: readonly Patch[]) => void;
}

/** The handler, for one run. Every call is checked against the CV as it stands before any change. */
export function tailorHandlers(run: TailorRun) {
  return TailorToolkit.toLayer({
    ac_resume_propose_diff: ({ patches }) => {
      const checked = checkPatches(run.cv, run.citable, patches);
      run.propose(checked.accepted.map((found) => found.patch));
      return Effect.succeed({
        accepted: checked.accepted.map((found) => found.index),
        rejected: checked.rejected.map(({ index, reason }) => ({ index, reason })),
      });
    },
  });
}
