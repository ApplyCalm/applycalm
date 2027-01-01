// What the test of Your turn shares: made-up applications that wait for the person, one of every
// kind, written into the workspace as the agent's turns would leave them, and the page's parts.
import { join } from "node:path";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { noteLinked } from "@applycalm/core/asked-link";
import { handOff } from "@applycalm/core/fill";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { keepSiteAnswer } from "@applycalm/core/portal";
import { askQuestion, type QuestionAsk } from "@applycalm/core/questions";
import { append, askSite, endRun, proposeRoute, startRun, waitingAsk } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";
import { until } from "./until.ts";

// Made-up data only (AGENTS.md, rule 8).
export interface Job {
  readonly company: string;
  readonly role: string;
  /** The address of the form the agent asks about. */
  readonly form: string;
}
export const ORCHARD: Job = {
  company: "Orchard Lane",
  role: "Garden Planner",
  form: "https://careers.orchard-lane.example/jobs/garden-planner",
};
export const LUMEN: Job = {
  company: "Lumen Works",
  role: "Lamp Maker",
  form: "https://jobs.lumenworks.example/lamp-maker",
};
/** Where the agent looks next for Lumen Works, while the person reads the first address. */
export const LUMEN_LATER = "https://lumenworks.recruiting.example/lamp-maker";
/** No page of the job led there, and the employer's name is not in it. */
export const TALLBIRD: Job = {
  company: "Tallbird",
  role: "Bird Keeper",
  form: "https://apply-here.example/form/8841",
};
/** No page of the job led there, and its name has no letter an address can show. */
export const SEAGULL: Job = {
  company: "شركة النورس",
  role: "Harbour Guide",
  form: "https://jobs-here.example/form/8842",
};
export const MAPS: Job = {
  company: "Kestrel Maps",
  role: "Map Designer",
  form: "https://kestrelmaps.example/apply",
};
export const HARBOUR: Job = {
  company: "Harbour Tea",
  role: "Tea Taster",
  form: "https://harbourtea.example/apply",
};
export const QUARRY: Job = {
  company: "Quarry Books",
  role: "Shop Lead",
  form: "https://quarrybooks.example/apply",
};
export const PAPER: Job = {
  company: "Paper Kite",
  role: "Kite Builder",
  form: "https://paperkite.example/apply",
};
export const SUMMARY = "Front-end engineer who draws the maps couriers read.";
export const QUESTIONS = {
  [HARBOUR.company]: "Why do you want to work at Harbour Tea?",
  [QUARRY.company]: "When could you start at Quarry Books?",
};

const inWorkspace = <A, E>(folder: string, work: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(work, storageLayer(join(folder, "workspace"))));

const hostOf = (address: string) => new URL(address).hostname;

interface Asking {
  readonly id: number;
  readonly run: number;
}

/** The agent asks about `form`, and keeps whether a page it read led there. */
const asks = ({ id, run }: Asking, form: string, linked: boolean) =>
  Effect.gen(function* () {
    yield* proposeRoute(run, { kind: "employer_site", url: form, evidence: "Its careers page." });
    yield* askSite(run, hostOf(form));
    yield* noteLinked({ application: id, run }, linked ? [hostOf(form)] : []);
  });

/** An application whose job is read, with its first run, which asks about the form's address. */
const asked = (folder: string, { company, role, form }: Job, linked = true) =>
  Effect.gen(function* () {
    const id = yield* addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: `https://jobs.example/${hostOf(form)}`,
      status: "in_progress",
    });
    const description = `${company} looks for a ${role}.`;
    yield* recordJob(join(folder, "workspace"), id, { company, role, description, language: "en" });
    const run = yield* startRun(id, "codex");
    yield* asks({ id, run }, form, linked);
    return { id, run };
  });

const answers = (application: number, confirmed: boolean) =>
  Effect.gen(function* () {
    const waiting = yield* waitingAsk(application);
    // An answer to no card is refused, so a seed that asks nothing fails here.
    const { domain = "", at = "" } = waiting?.ask ?? {};
    yield* keepSiteAnswer(application, { domain, asked: at, confirmed });
  });

/** One that waits with `next`, which its second run did after the person's yes to its address. */
const further = <E>(
  folder: string,
  job: Job,
  next: (of: {
    readonly id: number;
    readonly run: number;
  }) => Effect.Effect<unknown, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const { id, run } = yield* asked(folder, job);
    yield* answers(id, true);
    yield* endRun(run, "ended");
    const second = yield* startRun(id, "codex");
    yield* next({ id, run: second });
    yield* endRun(second, "ended");
    return id;
  });

/** Its CV changes wait. The CV and the entry are the first the import saved. */
const withChanges = (folder: string) =>
  further(folder, MAPS, ({ id, run }) =>
    Effect.gen(function* () {
      const fit = { strengths: ["Five years of front-end work"], gaps: [] };
      yield* proposeCv(run, { cv: 1, reasons: ["It shows the map work"], fit });
      yield* chooseCv(id, 1, "en");
      yield* keepTailoring(run, [{ kind: "replace_summary", text: SUMMARY, cites: [1] }]);
    }),
  );

const withQuestion = (folder: string, job: Job) =>
  further(folder, job, ({ run }) =>
    askQuestion(run, { question: QUESTIONS[job.company] ?? "", draft: "" }),
  );

const stopped = (folder: string) =>
  further(folder, PAPER, ({ run }) =>
    append(run, [{ kind: "ended", reason: "stopped", at: new Date().toISOString() }]),
  );

const address = (folder: string, job: Job, linked = true) =>
  asked(folder, job, linked).pipe(
    Effect.tap(({ run }) => endRun(run, "ended")),
    Effect.map(({ id }) => id),
  );

/** One the person turned down before, which the agent asks about once more. */
const refused = (folder: string, job: Job) =>
  Effect.gen(function* () {
    const id = yield* address(folder, job, false);
    yield* answers(id, false);
    const run = yield* startRun(id, "codex");
    yield* asks({ id, run }, job.form, false);
    yield* endRun(run, "ended");
    return id;
  });

/** Every kind of thing that waits, by the application's id. `local` is a page the test can open. */
export const seedWaiting = (folder: string, local: Job) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      return {
        orchard: yield* address(folder, ORCHARD),
        local: yield* address(folder, local),
        lumen: yield* address(folder, LUMEN),
        tallbird: yield* refused(folder, TALLBIRD),
        seagull: yield* address(folder, SEAGULL, false),
        maps: yield* withChanges(folder),
        harbour: yield* withQuestion(folder, HARBOUR),
        quarry: yield* withQuestion(folder, QUARRY),
        paper: yield* stopped(folder),
      };
    }),
  );
export type Seeded = Awaited<ReturnType<typeof seedWaiting>>;

/** More, for a list that still scrolls in the smallest window once one of its rows went. */
export const MORE: readonly Job[] = [
  { company: "Copper Lane", role: "Kettle Maker", form: "https://copperlane.example/apply" },
  { company: "Willow Mill", role: "Paper Maker", form: "https://willowmill.example/apply" },
  { company: "Amber Forge", role: "Lock Maker", form: "https://amberforge.example/apply" },
  { company: "Heron Press", role: "Map Printer", form: "https://heronpress.example/apply" },
];

/** Enough addresses to scroll through, with `local`, which the test can open, as the last. */
export const seedAddresses = (folder: string, local: Job, more: readonly Job[] = []) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      const tallbird = yield* address(folder, TALLBIRD, false);
      for (const job of [ORCHARD, MAPS, HARBOUR, QUARRY, PAPER, ...more])
        yield* address(folder, job);
      return {
        tallbird,
        lumen: yield* address(folder, LUMEN),
        local: yield* address(folder, local),
      };
    }),
  );

/** Two questions of two applications, and an address. */
export const seedQuestions = (folder: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      return {
        tallbird: yield* address(folder, TALLBIRD, false),
        harbour: yield* withQuestion(folder, HARBOUR),
        quarry: yield* withQuestion(folder, QUARRY),
      };
    }),
  );

/** What several employers ask in the same words, save for the marks of each form. */
export const NOTICE = "What is your notice period?";

/** One whose form is being filled, as its CV is approved, and which asked `questions` there. */
const filling = (folder: string, job: Job, questions: readonly QuestionAsk[]) =>
  Effect.gen(function* () {
    const id = yield* further(folder, job, ({ id: application, run }) =>
      Effect.gen(function* () {
        yield* proposeCv(run, { cv: 1, reasons: ["It fits"], fit: { strengths: [], gaps: [] } });
        yield* chooseCv(application, 1, "en");
        yield* keepTailoring(run, []);
      }),
    );
    yield* approveTailoring(id, [], "resume.pdf");
    const fill = yield* startRun(id, "codex");
    for (const question of questions) yield* askQuestion(fill, question);
    yield* endRun(fill, "ended");
    return id;
  });

/** Three forms that ask the same, two of them with one draft, and one that asks something else too. */
export const seedNotice = (folder: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      return {
        harbour: yield* filling(folder, HARBOUR, [{ question: NOTICE, draft: "One month" }]),
        quarry: yield* filling(folder, QUARRY, [
          { question: `${NOTICE} *`, draft: "4 weeks, or less if needed" },
          { question: QUESTIONS[QUARRY.company] ?? "" },
        ]),
        paper: yield* filling(folder, PAPER, [
          { question: `${NOTICE} (required)`, draft: "One month" },
        ]),
      };
    }),
  );

/** What two employers ask with the same choices, each form in its own case. */
export const LICENCE = "Do you have a driver's licence?";

const asksBoth = (folder: string, job: Job, yes: string, no: string) =>
  filling(folder, job, [
    { question: NOTICE, draft: "One month" },
    { question: LICENCE, draft: yes, options: [yes, no] },
  ]);

/** Three forms that ask the same two questions, with drafts that agree on both. */
export const seedLicence = (folder: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      return {
        harbour: yield* asksBoth(folder, HARBOUR, "Yes", "No"),
        quarry: yield* asksBoth(folder, QUARRY, "YES", "NO"),
        paper: yield* asksBoth(folder, PAPER, "Yes", "No"),
      };
    }),
  );

/** One more form that asks it, of which the open page hears nothing. */
export const asksNotice = (folder: string, draft = "Two months") =>
  inWorkspace(folder, filling(folder, MAPS, [{ question: NOTICE, draft }]));

/** One more question of the form of `application`, of which the open page hears nothing. */
export const asksMore = (folder: string, application: number) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      const run = yield* startRun(application, "codex");
      yield* askQuestion(run, { question: "Can you work on weekends?", draft: "" });
      yield* endRun(run, "ended");
    }),
  );

/** Has the database refuse what is kept for `application`, or keep it again. */
export const refusesToKeep = (folder: string, application: number, on: boolean) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* on
        ? sql`
            CREATE TRIGGER ${sql(`refuses_${String(application)}`)} BEFORE UPDATE ON agent_runs
            WHEN NEW.application_id = ${sql.literal(String(application))}
            BEGIN SELECT RAISE(ABORT, 'refused by the test'); END
          `
        : sql`DROP TRIGGER ${sql(`refuses_${String(application)}`)}`;
    }),
  );

/** What each employer asks of its own job, with the same options at the same place of its card. */
export const SAME = { options: ["Yes", "No"] };

const withSame = (folder: string, job: Job) =>
  further(folder, job, ({ run }) =>
    askQuestion(run, { ...SAME, question: `Can you work at ${job.company}?`, draft: "" }),
  );

/** A question of three applications, so its card stands at one place until the last. */
export const seedSame = (folder: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      return {
        harbour: yield* withSame(folder, HARBOUR),
        quarry: yield* withSame(folder, QUARRY),
        paper: yield* withSame(folder, PAPER),
      };
    }),
  );

/** One more address that a fact speaks against, of which the open page hears nothing. */
export const asksDoubtful = (folder: string) =>
  inWorkspace(folder, address(folder, SEAGULL, false));

/** A form that was filled, whose page is open no more. */
export const seedForm = (folder: string) =>
  inWorkspace(
    folder,
    further(folder, MAPS, ({ run }) =>
      handOff(run, { reason: "ready_to_submit", message: "Read the form." }),
    ),
  );

/** The agent asks about another address of `application`, of which the open page hears nothing. */
export const asksElsewhere = (folder: string, application: number, form: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      yield* answers(application, false);
      const run = yield* startRun(application, "codex");
      yield* asks({ id: application, run }, form, true);
      yield* endRun(run, "ended");
    }),
  );

export const turnPage = (page: Page) => page.locator("[data-part=your-turn]");

/** What the person answered in the application `id`, in turn, with null for a file or a site. */
export const answersOf = (page: Page, id: number) =>
  page.evaluate(async (of) => {
    const { runs } = await window.applycalm.getJob(of);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => {
        if (event.kind !== "answer") return [];
        return ["text" in event ? event.text : null];
      }),
    );
  }, String(id));

/** Waits until the page takes a press again after what came up on it. */
export const rested = (page: Page) =>
  until("page at rest", async () =>
    (await turnPage(page).locator("[data-moved]").count()) === 0 ? true : undefined,
  );

export const addressOf = (page: Page, id: number) =>
  turnPage(page).locator(`[data-part=address][data-application="${id}"]`);
export const jobShown = (page: Page) => turnPage(page).locator("[data-part=turn-job]");
export const said = (page: Page) => turnPage(page).locator("[data-part=answer-said]");

/** How many wait of each kind, as the page's tabs say. */
export const counts = (page: Page) =>
  turnPage(page)
    .locator("li[data-kind]")
    .evaluateAll((tabs) =>
      Object.fromEntries(
        tabs.map((tab) => [tab.getAttribute("data-kind"), Number(tab.getAttribute("data-count"))]),
      ),
    );
