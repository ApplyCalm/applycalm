// The tools of a search for jobs (ARCHITECTURE §3.6, §6.6): one turn hands back the jobs a page
// lists, and another how each fits the person. The page is untrusted and so are the agent's words
// for it, so each part is kept only where the posting's own row says it. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { type ListedPage, says } from "@applycalm/browser-engine/listed-page";
import { FactKind, Holds, JOBS_MAX, Verdict } from "@applycalm/core/job-groups";
import type { JudgedJob, ReadJob, ReadPage } from "@applycalm/core/job-looks";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

const ToolFailure = Schema.Struct({ message: Schema.String });

/** The most facts the person is asked about. */
const QUESTIONS_MAX = 3;

const text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const named = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
const atMost = <S extends Schema.Top>(item: S, max: number) =>
  Schema.Array(item).check(Schema.isMaxLength(max));
const count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_000_000 }));

const ListedFact = Schema.Struct({
  label: named(60).annotate({
    description:
      "One or two words, the same for every job that has it, such as German, Agency or Night shifts.",
  }),
  kind: FactKind.annotate({
    description:
      "must when the job demands it, plus when it welcomes it, is when it only describes the job.",
  }),
  quote: named(300).annotate({ description: "The job's own words for it, copied from its row." }),
});

const WishAnswer = Schema.Struct({
  holds: Holds,
  quote: text(300).annotate({
    description: "For a no, the row's own words against the wish, copied. Else empty.",
  }),
});

const ListedJob = Schema.Struct({
  link: Schema.Int.annotate({ description: "The number in brackets of the job's own link." }),
  title: named(300),
  company: text(200),
  place: text(200),
  pay: text(200),
  wishes: atMost(WishAnswer, 12).annotate({
    description:
      "One answer for each of the person's wishes, in their order: yes or no only when the row says so, else unknown. ApplyCalm takes a no whose words the row does not hold as unknown.",
  }),
  facts: atMost(ListedFact, 8),
});

const JobsListedParameters = Schema.Struct({
  jobs: atMost(ListedJob, JOBS_MAX),
  questions: atMost(named(60), QUESTIONS_MAX).annotate({
    description: "The labels of facts to ask the person about, the one that matters most first.",
  }),
  total: Schema.NullOr(count).annotate({
    description: "How many jobs the page says there are in all, or null when it does not say.",
  }),
  unlinked: count.annotate({ description: "How many jobs of the page have no numbered link." }),
});
export type JobsListed = typeof JobsListedParameters.Type;

const Kept = Schema.Struct({
  kept: Schema.Int,
  /** How many parts were left out, as the job's own row does not say them. */
  unproven: Schema.Int,
});

const JobsListedTool = Tool.make("ac_jobs_listed", {
  description:
    "Hand back the jobs the page lists, in its order, at most 40. Copy the title, company, place and pay as the job's own row writes them, and leave one empty when the row does not say it. ApplyCalm checks each against the page and drops what it does not find. With no list of jobs on the page, hand back none. Call it once.",
  parameters: JobsListedParameters,
  success: Kept,
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const ListToolkit = Toolkit.make(JobsListedTool);

/** One page to read for jobs: what the agent was shown, and where what it found goes. */
export interface ListRun {
  readonly page: Pick<ListedPage, "address" | "wordsOf">;
  readonly wishes: readonly string[];
  readonly keep: (read: ReadPage) => void;
}

/** Keeps the parts a row says, and counts the ones it does not. */
function provenIn(words: string) {
  let unproven = 0;
  /** Whether the row holds `quote`, which an empty one never proves. */
  const quoted = (quote: string) => {
    if (says(words, quote)) return true;
    unproven += 1;
    return false;
  };
  const proven = (part: string) => part === "" || quoted(part);
  return { proven, quoted, unproven: () => unproven };
}

/** The jobs of `listed` that stand on the page, each with what its own row says of it. */
function provenJobs({ page, wishes }: ListRun, listed: JobsListed) {
  const words = page.wordsOf(listed.jobs.map(({ link }) => link));
  const jobs = new Map<string, ReadJob>();
  let unproven = 0;
  for (const { link, title, company, place, pay, wishes: answers, facts } of listed.jobs) {
    const [address, row] = [page.address(link), words.get(link)];
    if (address === undefined || row === undefined || jobs.has(address)) continue;
    if (!says(row, title)) continue;
    const said = provenIn(row);
    const shown = (part: string) => (said.proven(part) ? part.trim() : "");
    jobs.set(address, {
      address,
      title: title.trim(),
      company: shown(company),
      place: shown(place),
      pay: shown(pay),
      words: row,
      wishes: Object.fromEntries(
        wishes.map((wish, at) => {
          const { holds = "unknown", quote = "" } = answers[at] ?? {};
          return [wish, holds === "no" && !said.quoted(quote) ? "unknown" : holds];
        }),
      ),
      facts: facts.filter(({ quote }) => said.proven(quote)),
    });
    unproven += said.unproven();
  }
  return { jobs: [...jobs.values()], unproven };
}

/** The handler of one page. A second list after one was taken is refused. */
export function listHandlers(run: ListRun) {
  let taken = false;
  return ListToolkit.toLayer({
    ac_jobs_listed: (listed) => {
      if (taken) return Effect.fail({ message: "This page already has its list." });
      if (listed.jobs.some(({ wishes }) => wishes.length !== run.wishes.length))
        return Effect.fail({
          message: `Give each job one answer for each of the ${run.wishes.length} wishes.`,
        });
      const { jobs, unproven } = provenJobs(run, listed);
      if (jobs.length === 0 && listed.jobs.length > 0)
        return Effect.fail({
          message:
            "No job stands on the page as given. Name each by the number of its own link, and copy its title.",
        });
      taken = true;
      const known = new Set(jobs.flatMap(({ facts }) => facts.map(({ label }) => label)));
      const questions = listed.questions.filter((label) => known.has(label));
      const { total, unlinked } = listed;
      run.keep({ jobs, questions, total, unlinked, full: listed.jobs.length >= JOBS_MAX });
      return Effect.succeed({ kept: jobs.length, unproven });
    },
  });
}

const JudgedLine = Schema.Struct({
  text: named(200).annotate({ description: "One short, plain line for the person." }),
  quote: named(300).annotate({ description: "The posting's own words it stands on, copied." }),
});

const JobsJudgedParameters = Schema.Struct({
  jobs: atMost(
    Schema.Struct({
      job: Schema.Int.annotate({ description: "The job's number in the task." }),
      verdict: Verdict.annotate({
        description:
          "good when the profile meets what the posting asks, look when something is open, out when the posting asks for something the profile plainly lacks.",
      }),
      fits: Schema.NullOr(JudgedLine).annotate({
        description: "What fits best. A good job needs it.",
      }),
      gap: Schema.NullOr(JudgedLine).annotate({
        description:
          "What the person lacks, or null when nothing. A job that is out needs it, as its reason.",
      }),
      cv: Schema.NullOr(Schema.Int).annotate({
        description:
          "The id of the CV in the task that fits the job best, or null with no CV there.",
      }),
    }),
    JOBS_MAX,
  ).check(Schema.isMinLength(1)),
});

const JobsJudgedTool = Tool.make("ac_jobs_judged", {
  description:
    "Say how each job fits the person's profile. Each line stands on words of that job's posting, and ApplyCalm drops a line whose quote the posting does not hold. Judge every job of the task in one call.",
  parameters: JobsJudgedParameters,
  success: Kept,
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const JudgeToolkit = Toolkit.make(JobsJudgedTool);

/** The jobs to judge, the first of them number 1 to the agent, the CVs to pick from, and where the verdicts go. */
export interface JudgeRun {
  readonly jobs: readonly { readonly id: number; readonly words: string }[];
  /** The ids of the person's CVs. Any other the agent names counts as none. */
  readonly cvs: readonly number[];
  readonly keep: (judged: ReadonlyMap<number, JudgedJob>) => void;
}

export function judgeHandlers({ jobs, cvs, keep }: JudgeRun) {
  return JudgeToolkit.toLayer({
    ac_jobs_judged: (given) => {
      const judged = new Map<number, JudgedJob>();
      let unproven = 0;
      for (const { job, verdict, fits, gap, cv } of given.jobs) {
        const known = jobs[job - 1];
        if (known === undefined) continue;
        const said = provenIn(known.words);
        const [fit, lack] = [fits, gap].map((line) =>
          line !== null && said.proven(line.quote) ? line : null,
        );
        // A verdict with nothing of the posting behind it is no more than a guess.
        const stands = verdict === "good" ? fit : verdict === "out" ? lack : true;
        judged.set(known.id, {
          verdict: stands ? verdict : "look",
          fits: fit ?? null,
          gap: lack ?? null,
          cv: cv !== null && cvs.includes(cv) ? cv : null,
        });
        unproven += said.unproven();
      }
      if (judged.size === 0)
        return Effect.fail({ message: `Name each job by its number, 1 to ${jobs.length}.` });
      keep(judged);
      return Effect.succeed({ kept: judged.size, unproven });
    },
  });
}
