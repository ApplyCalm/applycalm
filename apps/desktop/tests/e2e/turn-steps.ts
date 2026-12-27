// What the test of Your turn shares: made-up applications that wait for the person, one of every
// kind, written into the workspace as the agent's turns would leave them, and the page's parts.
import { join } from "node:path";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { noteLinked } from "@applycalm/core/asked-link";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { keepSiteAnswer } from "@applycalm/core/portal";
import { askQuestion } from "@applycalm/core/questions";
import { append, askSite, endRun, proposeRoute, startRun, waitingAsk } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { keepTailoring } from "@applycalm/core/tailor";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";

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

/** The agent asks about `form`, and keeps whether a page it read led there. */
const asks = (run: number, form: string, linked: boolean) =>
  Effect.gen(function* () {
    yield* proposeRoute(run, { kind: "employer_site", url: form, evidence: "Its careers page." });
    yield* askSite(run, hostOf(form));
    yield* noteLinked(run, linked ? [hostOf(form)] : []);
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
    yield* asks(run, form, linked);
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

/** Every kind of thing that waits, by the application's id. `local` is a page the test can open. */
export const seedWaiting = (folder: string, local: Job) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      const address = (job: Job, linked = true) =>
        asked(folder, job, linked).pipe(
          Effect.tap(({ run }) => endRun(run, "ended")),
          Effect.map(({ id }) => id),
        );
      return {
        orchard: yield* address(ORCHARD),
        local: yield* address(local),
        lumen: yield* address(LUMEN),
        tallbird: yield* address(TALLBIRD, false),
        maps: yield* withChanges(folder),
        harbour: yield* withQuestion(folder, HARBOUR),
        quarry: yield* withQuestion(folder, QUARRY),
        paper: yield* stopped(folder),
      };
    }),
  );
export type Seeded = Awaited<ReturnType<typeof seedWaiting>>;

/** The agent asks about another address of `application`, of which the open page hears nothing. */
export const asksElsewhere = (folder: string, application: number, form: string) =>
  inWorkspace(
    folder,
    Effect.gen(function* () {
      yield* answers(application, false);
      const run = yield* startRun(application, "codex");
      yield* asks(run, form, true);
      yield* endRun(run, "ended");
    }),
  );

export const turnPage = (page: Page) => page.locator("[data-part=your-turn]");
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
