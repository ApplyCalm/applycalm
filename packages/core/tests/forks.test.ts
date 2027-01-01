// A fork of an application (T3_FEATURES row 42): what it takes along, what it asks again, and that
// two applications for one job are never both sent by accident. Made-up data only.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { agentChoiceOf, chooseAgent } from "../src/agent-choices.ts";
import { answerFiles } from "../src/answer-files.ts";
import { applicationProfiles, giveProfile } from "../src/application-profiles.ts";
import { applicationFolder, listApplications, statusOf } from "../src/applications.ts";
import { answerWithFiles } from "../src/attachments.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { chooseCv, dueTurn, recordedJob, waitingFit } from "../src/fit.ts";
import { familyOf, forkHold, noOtherSent, OtherSent } from "../src/fork-hold.ts";
import {
  chooseAnother,
  forkApplication,
  forkName,
  goOnPast,
  HoldChanged,
  NotForkable,
} from "../src/forks.ts";
import { mentionable, mentionFacts } from "../src/mention-facts.ts";
import { keepMessage } from "../src/messages.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { answerQuestion, askQuestion, givenAnswers } from "../src/questions.ts";
import {
  addRunEvent,
  confirmedHosts,
  endRun,
  proposeRoute,
  runsOf,
  startRun,
  waitingAsk,
} from "../src/runs.ts";
import { noteMaybeSent } from "../src/sent-forms.ts";
import { waitingTailoring } from "../src/tailor.ts";
import { renameApplication, setPinned } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { BOARD, failure } from "./filling.ts";
import {
  anotherCv,
  approve,
  approved,
  atTime,
  CHANGES,
  endAll,
  fork,
  holdKey,
  HOST,
  inStore,
  kinds,
  NOW,
  readyFork,
  tailored,
  yes,
} from "./family.ts";
import { recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PICK = { account: null, model: "gpt-6.2-sol", effort: "high", serviceTier: null };
const WHY = "Why do you want to work here?";

void test("a fork takes the job, the CV with the changes kept, the agent and the answers", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    await atTime(folder, NOW, chooseAgent(id, PICK));
    await atTime(folder, NOW, giveProfile(id, "2"));
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    for (const question of ["Which garden is yours?", WHY])
      await atTime(folder, NOW, askQuestion(run, { question }));
    const answer = { number: 2, text: "For the maps.", save: false };
    await atTime(
      folder,
      NOW,
      answerWithFiles(folder, id, answer, [{ name: "map.png", bytes: PNG }]),
    );
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW, setPinned(id, true));
    await atTime(folder, NOW, keepMessage(id, "Mention the maps."));

    const made = await fork(folder, id);

    assert.deepEqual(
      await inStore(folder, recordedJob(folder, made)),
      await inStore(folder, recordedJob(folder, id)),
    );
    assert.deepEqual((await inStore(folder, waitingTailoring(made)))?.patches, [CHANGES[1]]);
    assert.deepEqual(await inStore(folder, agentChoiceOf(made)), PICK);
    assert.equal((await inStore(folder, applicationProfiles)).get(made), "2");
    // The question with no answer yet stays behind, so the other one is the fork's first.
    const given = [{ question: WHY, answer: "For the maps." }];
    assert.deepEqual(await inStore(folder, givenAnswers(made)), given);
    const own = await inStore(folder, applicationFolder(made));
    assert.ok(own);
    assert.notEqual(own, await inStore(folder, applicationFolder(id)));
    assert.deepEqual(JSON.parse(readFileSync(join(folder, own, "answers.json"), "utf8")), given);
    const [file] = await inStore(folder, answerFiles(made));
    assert.deepEqual([file?.question, file?.name], [1, "map.png"]);
    const kept = join(folder, "attachments", String(made), `${String(file?.id)}.png`);
    assert.deepEqual(new Uint8Array(readFileSync(kept)), PNG);
    const states = await inStore(
      folder,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        return yield* sql<{ words: number; pinned: number }>`
          SELECT (SELECT COUNT(*) FROM messages WHERE application_id = ${made}) AS words,
            (SELECT pinned FROM thread_state WHERE application_id = ${made}) AS pinned
        `;
      }),
    );
    assert.deepEqual({ ...states[0] }, { words: 0, pinned: 0 });
  }));

void test("a fork asks about its site again, and starts no turn by itself", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), []);
    assert.equal((await inStore(folder, waitingAsk(made)))?.ask.domain, HOST);
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    assert.deepEqual(
      (await inStore(folder, runsOf(made))).map(({ state }) => state),
      ["ended"],
    );
    assert.deepEqual(await kinds(folder, made), ["forked", "site", "fit", "cvChoice", "tailor"]);
    // The first one stays as it was.
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
    assert.deepEqual(await inStore(folder, confirmedHosts(id)), [HOST]);
  }));

void test("the agent opens the form of a fork only once the person asks for it", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    // Either card can be answered first, and the fork waits on the person until both are.
    await yes(folder, made);
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    await approve(folder, made, [0]);
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    const hold = await inStore(folder, forkHold(made));
    assert.deepEqual([hold?.form, hold?.sent], [true, []]);

    assert.equal(await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made))), true);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
    assert.equal(await inStore(folder, statusOf(made)), "in_progress");
    assert.equal(await inStore(folder, forkHold(made)), undefined);
  }));

void test("a CV approved before the site question is answered starts nothing either", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await approve(folder, made, [0]);
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    // The notice can't ask for the form while the site is not confirmed.
    assert.equal(await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made))), false);
    await yes(folder, made);
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    assert.equal(await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made))), true);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
  }));

void test("after Not this site the agent looks again, and the fork's CV waits all the while", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await atTime(folder, NOW, answerCard(made, { domain: HOST, confirmed: false }));
    assert.equal(await inStore(folder, dueTurn(made)), "job");
    assert.equal(await inStore(folder, statusOf(made)), "in_progress");
    const again = await atTime(folder, NOW, startRun(made, "codex"));
    await atTime(folder, NOW, proposeRoute(again, BOARD));
    await atTime(folder, NOW, endRun(again, "ended"));
    assert.equal(await inStore(folder, statusOf(made)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    // With no form there is nothing to ask for, so the pack follows the approval.
    await approve(folder, made, [0]);
    assert.equal(await inStore(folder, dueTurn(made)), "pack");
  }));

void test("once one is sent the others stop until their person says to go on", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made)));
    assert.equal(await inStore(folder, dueTurn(made)), "fill");

    await atTime(folder, NOW, moveApplication(id, "applied"));
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    const hold = await inStore(folder, forkHold(made));
    assert.deepEqual(hold?.sent, [{ id, state: "sent" }]);
    assert.ok((await failure(folder, noOtherSent(made))) instanceof OtherSent);
    assert.equal(await inStore(folder, forkHold(id)), undefined);

    assert.equal(await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made))), true);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
    await inStore(folder, noOtherSent(made));
  }));

void test("the first one stops too when its fork is sent, also once that is archived", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, moveApplication(made, "applied"));
    assert.equal(await inStore(folder, dueTurn(id)), "none");
    // Archived after it was sent, it was sent all the same.
    await atTime(folder, NOW, moveApplication(made, "archived"));
    assert.deepEqual((await inStore(folder, forkHold(id)))?.sent, [{ id: made, state: "sent" }]);
    // Moved back to work by its person, it was not.
    await atTime(folder, NOW, moveApplication(made, "needs_you"));
    assert.equal(await inStore(folder, forkHold(id)), undefined);
  }));

void test("a form that may have been the application is told in softer words, and again once sure", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    await atTime(folder, NOW, noteMaybeSent(id, HOST));
    assert.deepEqual((await inStore(folder, forkHold(made)))?.sent, [{ id, state: "maybe" }]);
    await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made)));
    assert.equal(await inStore(folder, forkHold(made)), undefined);
    await atTime(folder, NOW, moveApplication(id, "applied"));
    assert.deepEqual((await inStore(folder, forkHold(made)))?.sent, [{ id, state: "sent" }]);
  }));

void test("an answer to a notice that has changed since goes nowhere", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    const before = await holdKey(folder, made);
    await atTime(folder, NOW, moveApplication(id, "applied"));
    assert.ok((await failure(folder, goOnPast(made, before))) instanceof HoldChanged);
    assert.equal(await inStore(folder, dueTurn(made)), "none");
  }));

void test("a yes to go on starts no turn on a tab the person took over", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made)));
    const fill = await atTime(folder, NOW, startRun(made, "codex"));
    await atTime(folder, NOW, addRunEvent(fill, { kind: "agent", text: "Filling." }));
    await atTime(folder, NOW, endRun(fill, "ended", { kind: "ended", reason: "tookControl" }));
    await atTime(folder, NOW, moveApplication(id, "applied"));
    assert.equal(await atTime(folder, NOW, goOnPast(made, await holdKey(folder, made))), false);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
  }));

void test("a fork can start from another CV, which is tailored anew once chosen", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const studio = await anotherCv(folder);
    const made = await fork(folder, id);
    await yes(folder, made);
    await atTime(folder, NOW, chooseAnother(made));
    assert.notEqual(await inStore(folder, waitingFit(made)), undefined);
    assert.equal(await inStore(folder, waitingTailoring(made)), undefined);
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    await atTime(folder, NOW, chooseCv(made, studio, "en"));
    assert.equal(await inStore(folder, dueTurn(made)), "tailor");
    assert.equal(await inStore(folder, statusOf(made)), "in_progress");
    // The first one keeps its CV, and its card is answered for good.
    assert.ok((await failure(folder, chooseAnother(id))) instanceof NotForkable);
  }));

void test("a fork past work or with a closed posting starts from no other CV", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await yes(folder, made);
    await atTime(folder, NOW, moveApplication(made, "applied"));
    assert.ok((await failure(folder, chooseAnother(made))) instanceof NotForkable);
    assert.equal(await inStore(folder, statusOf(made)), "applied");
    await atTime(folder, NOW, moveApplication(made, "needs_you"));
    await atTime(folder, NOW, keepPostingAnswer(made, "closed"));
    assert.ok((await failure(folder, chooseAnother(made))) instanceof NotForkable);
  }));

void test("only an application with a CV proposed and an open posting can be forked", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    await atTime(folder, NOW, keepPostingAnswer(id, "closed"));
    assert.ok((await failure(folder, forkApplication(folder, id))) instanceof NotForkable);
    assert.ok((await failure(folder, forkApplication(folder, 99))) instanceof NotForkable);
    assert.equal(readdirSync(join(folder, "applications")).length, 1);
    const { application } = await recorded(folder);
    const before = await inStore(folder, listApplications);
    assert.ok((await failure(folder, forkApplication(folder, application))) instanceof NotForkable);
    assert.deepEqual(await inStore(folder, listApplications), before);
    assert.equal(readdirSync(join(folder, "applications")).length, 2);
  }));

void test("a fork that can't be made leaves no folder and no row", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const before = await inStore(folder, listApplications);
    const breaking = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      // The last thing a fork writes to the database is its folder, on its own row.
      yield* sql`
        CREATE TEMP TRIGGER refuse BEFORE UPDATE OF workspace_dir ON applications
        BEGIN SELECT RAISE(ABORT, 'no workspace'); END
      `;
      return yield* Effect.flip(forkApplication(folder, id));
    });
    assert.match(inspect(await atTime(folder, NOW, breaking), { depth: 9 }), /no workspace/);
    assert.deepEqual(await inStore(folder, listApplications), before);
    assert.equal(readdirSync(join(folder, "applications")).length, 1);
    assert.equal(existsSync(join(folder, "attachments", "2")), false);
    assert.deepEqual(await inStore(folder, familyOf(id)), []);
  }));

void test("a fork whose CV was not chosen yet asks for one, and forks of forks are one family", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const first = await fork(folder, id);
    await atTime(folder, NOW, chooseAnother(first));
    const second = await fork(folder, first);
    assert.deepEqual(await kinds(folder, second), ["forked", "site", "fit"]);
    const family = await inStore(folder, familyOf(second));
    assert.deepEqual(
      family.map(({ id: member, cameFrom, name }) => [member, cameFrom, name]),
      [
        [id, null, null],
        [first, id, "Frontend Engineer, Maps (2)"],
        [second, first, "Frontend Engineer, Maps (3)"],
      ],
    );
  }));

void test("a question answered while another is sent leaves the application with its person", () =>
  inFolder(async (folder) => {
    const id = await approved(folder);
    await endAll(folder, id);
    const made = await fork(folder, id);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, askQuestion(run, { question: WHY }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW, moveApplication(made, "applied"));
    await atTime(folder, NOW, answerQuestion(id, { number: 1, text: "The maps.", save: false }));
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(id)), "none");
  }));

void test("deleting one of them leaves the others whole, and a sent one still counts", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const first = await fork(folder, id);
    const second = await fork(folder, first);
    const remove = (gone: number) =>
      atTime(folder, NOW, deleteApplication(folder, gone, deletedIn(folder, gone)));
    const before = await inStore(folder, runsOf(second));

    await remove(first);
    const left = (await inStore(folder, familyOf(second))).map((one) => [one.id, one.cameFrom]);
    assert.deepEqual(left, [
      [id, null],
      [second, null],
    ]);
    assert.deepEqual(await inStore(folder, runsOf(second)), before);
    assert.ok((await inStore(folder, recordedJob(folder, second))).description);
    // The one deleted was not sent, so nothing more holds the others.
    assert.equal(await inStore(folder, forkHold(id)), undefined);

    await atTime(folder, NOW, moveApplication(id, "applied"));
    await remove(id);
    assert.deepEqual((await inStore(folder, forkHold(second)))?.sent, [
      { id: null, state: "sent" },
    ]);
    await atTime(folder, NOW, goOnPast(second, await holdKey(folder, second)));
    assert.deepEqual((await inStore(folder, forkHold(second)))?.sent, []);
  }));

void test("a mention names a fork by its own name, and the first one by its role as before", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const role = "Frontend Engineer, Maps";
    const mention = { kind: "application" as const, id, title: role, org: "Kestrel Maps" };
    const made = await fork(folder, id);
    const offered = (await inStore(folder, mentionable(made))).applications;
    assert.deepEqual(
      offered.map(({ title }) => title),
      [role],
    );
    const fromFirst = (await inStore(folder, mentionable(id))).applications;
    assert.deepEqual(
      fromFirst.map(({ title }) => title),
      [`${role} (2)`],
    );
    await atTime(folder, NOW, renameApplication(id, "The long shot"));
    const facts = await inStore(folder, mentionFacts(made, mention));
    assert.equal(facts?.kind, "application");
    const renamed = { ...mention, title: "The long shot" };
    assert.notEqual(await inStore(folder, mentionFacts(made, renamed)), undefined);
    const wrong = { ...mention, title: "Another" };
    assert.equal(await inStore(folder, mentionFacts(made, wrong)), undefined);
  }));

void test("a fork's name counts on from the job's or the person's own", () => {
  assert.equal(forkName("Tester", [null]), "Tester (2)");
  assert.equal(forkName("Tester (2)", [null, "Tester (2)"]), "Tester (3)");
  assert.equal(forkName("Nurse (nights)", []), "Nurse (nights) (2)");
});
