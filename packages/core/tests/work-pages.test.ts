// The page the agent works on for each application, by which the line keeps two agents off one
// website (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication } from "../src/applications.ts";
import { askSite, proposeRoute, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { workPages } from "../src/work-pages.ts";
import { inFolder, run } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const JOB = "https://board.kestrel.example/jobs/1";
const FORM = "https://careers.orchard.example/apply/1";

const add = (sourceUrl: string | null) =>
  addApplication({
    company: "Orchard",
    roleTitle: "Map designer",
    location: null,
    sourceUrl,
    status: "in_progress",
  });

/** A run of `application` finds the form at `url`, and asks for its site. */
const finds = (application: number, url: string) =>
  Effect.gen(function* () {
    const id = yield* startRun(application, "codex");
    yield* proposeRoute(id, { kind: "employer_site", url, evidence: "The job names it." });
    yield* askSite(id, new URL(url).hostname);
  });

void test("an application is worked on at its job, then at the form the person confirmed", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [application, words] = [yield* add(JOB), yield* add(null)];
        const pages = Effect.map(workPages([application, words]), (found) => [...found]);
        assert.deepEqual(yield* pages, [[application, JOB]]);
        yield* finds(application, FORM);
        assert.deepEqual(yield* pages, [[application, JOB]], "no yes confirmed it yet");
        const domain = new URL(FORM).hostname;
        yield* answerCard(application, { domain, confirmed: true });
        assert.deepEqual(yield* pages, [[application, FORM]]);
        // A later form on a host with no yes is not where it works, though another host has one.
        yield* finds(application, "https://forms.lantern.example/1");
        assert.deepEqual(yield* pages, [[application, JOB]]);
        assert.deepEqual([...(yield* workPages([]))], []);
      }),
    );
  }));
