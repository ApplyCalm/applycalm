// A new application the agent proposes (ARCHITECTURE §3.6): one card at a time, a no that holds, and
// nothing made before the person's yes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addedIn, applicationProfiles } from "@applycalm/core/application-profiles";
import { listApplications } from "@applycalm/core/applications";
import { endTurn } from "@applycalm/core/approvals";
import { dueTurn } from "@applycalm/core/fit";
import { keepMessage, messagesOf, takeMessages } from "@applycalm/core/messages";
import type { ProposedJob } from "@applycalm/core/other-applications";
import { runsOf, startRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { type AddEnded, approvals } from "../../src/main/job-approvals.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { within } from "../../src/main/one-card.ts";
import { linksIn, type Proposing, proposals, turnProposals } from "../../src/main/proposed-jobs.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
// Made-up data only (AGENTS.md, rule 8).
const GRID: ProposedJob = { company: "Harbor Grid", role: "Designer" };
const LINK = "https://harbor-grid.example/jobs/7?from=list";
const still = () => new AbortController().signal;

const NO: AddEnded = { ended: "refused" };

/** The proposals of a turn whose person answers as `answers` says, in order. */
function turn(answers: readonly AddEnded[], part: Partial<Proposing> = {}) {
  const shown: ProposedJob[] = [];
  const said = { words: 0, looked: false };
  const propose = proposals({
    ask: async (job) => {
      shown.push(job);
      const answer = answers[shown.length - 1];
      assert.ok(answer);
      return answer;
    },
    links: async () => linksIn([`Add this one too: ${LINK}.`]),
    words: async () => said.words,
    noBefore: async () => undefined,
    looked: () => said.looked,
    holdMs: 10_000,
    gate: { taken: false },
    ...part,
  });
  return { propose: (job: ProposedJob) => propose(job, still()), shown, said };
}

void test("a yes adds the job once, however often the agent proposes it", LIMIT, async () => {
  const { propose, shown, said } = turn([{ added: 4 }]);
  const added = { status: "added", threadId: 4 };
  const link = "https://harbor-grid.example/jobs/9";
  assert.deepEqual(await propose({ ...GRID, link }), added);
  // The agent looked since, and the link is none of the person's, but its card is over already.
  said.looked = true;
  said.words = 1;
  assert.deepEqual(await propose({ ...GRID, link }), added);
  assert.deepEqual(await propose(GRID), added);
  assert.deepEqual(shown, [{ ...GRID, link }]);
});

void test("a no to another link of an added job leaves it added once", LIMIT, async () => {
  const { propose, shown } = turn([{ added: 4 }, NO]);
  const [first, second] = [
    { ...GRID, link: "https://harbor-grid.example/jobs/9" },
    { ...GRID, link: "https://harbor-grid.example/jobs/10" },
  ];
  const added = { status: "added", threadId: 4 };
  assert.deepEqual(await propose(first), added);
  assert.equal((await propose(second)).status, "no");
  for (const job of [GRID, first]) assert.deepEqual(await propose(job), added);
  assert.equal((await propose(second)).status, "no");
  assert.deepEqual(shown, [first, second]);
});

void test(
  "a card still open takes the same job again after a look, with its link or without",
  LIMIT,
  async () => {
    const answered = Promise.withResolvers<AddEnded>();
    const { propose, said } = turn([], { ask: () => answered.promise, holdMs: 1 });
    const link = "https://harbor-grid.example/jobs/9";
    assert.deepEqual(await propose({ ...GRID, link }), { status: "waitsForYes" });
    said.looked = true;
    for (const job of [{ ...GRID, link }, GRID])
      assert.deepEqual(await propose(job), { status: "waitsForYes" });
    answered.resolve({ added: 4 });
    assert.deepEqual(await propose(GRID), { status: "added", threadId: 4 });
  },
);

void test("a call that left before its card came up waits for nobody", async () => {
  const never = Promise.withResolvers<string>().promise;
  const wait = { holdMs: 500, signal: AbortSignal.abort() };
  const first = new Promise((resolve) => setImmediate(resolve, "still waits"));
  assert.equal(await Promise.race([within(never, "left", wait), first]), "left");
  assert.equal(await within(Promise.resolve("answered"), "left", wait), "answered");
});

void test("a no holds until the person writes again, and nothing is added", LIMIT, async () => {
  const { propose, shown, said } = turn([NO, { ended: "unanswered" }]);
  const [first, again] = [await propose(GRID), await propose(GRID)];
  assert.ok(first.status === "no" && again.status === "no");
  assert.match(first.message, /said no/);
  assert.equal(again.message, first.message);
  assert.equal(shown.length, 1);
  said.words = 1;
  const left = await propose(GRID);
  assert.ok(left.status === "no");
  assert.match(left.message, /ended with no answer/);
});

void test(
  "another job waits for the first one's answer, and a turn proposes five at most",
  LIMIT,
  async () => {
    const answered = Promise.withResolvers<AddEnded>();
    const asked: ProposedJob[] = [];
    const ask: Proposing["ask"] = (job) => {
      asked.push(job);
      return answered.promise;
    };
    const { propose } = turn([], { ask, holdMs: 1 });
    assert.deepEqual(await propose(GRID), { status: "waitsForYes" });
    const second = await propose({ ...GRID, role: "Engineer" });
    assert.ok(second.status === "no");
    assert.match(second.message, /still waits/);
    assert.deepEqual(asked, [GRID]);
    answered.resolve(NO);

    const many = turn([NO, NO, NO, NO, NO]);
    for (const at of [1, 2, 3, 4, 5]) await many.propose({ ...GRID, role: `Role ${at}` });
    const over = await many.propose({ ...GRID, role: "One more" });
    assert.ok(over.status === "no");
    assert.match(over.message, /which is the most/);
    assert.equal(many.shown.length, 5);
  },
);

void test(
  "a link is checked as a pasted one, and after a look only the person's own is taken",
  LIMIT,
  async () => {
    const { propose, shown, said } = turn([NO, NO, NO]);
    const refused = async (job: ProposedJob) => {
      const came = await propose(job);
      return came.status === "no" ? came.message : came.status;
    };
    for (const link of ["file:///etc/hosts", "javascript:alert(1)", "http://", "a job"])
      assert.match(await refused({ ...GRID, link }), /not a web address/, link);
    assert.match(await refused({ company: "", role: "Designer" }), /in words a reader can see/);
    assert.equal(shown.length, 0);
    said.looked = true;
    const carrying = "https://harbor-grid.example/jobs/7?from=list&note=notice-period";
    assert.match(await refused({ ...GRID, link: carrying }), /only a link the person wrote/);
    assert.equal(shown.length, 0);
    assert.match(await refused({ ...GRID, link: LINK }), /said no/);
    assert.match(await refused(GRID), /said no/);
    assert.equal(shown.length, 1);
  },
);

void test("the links of a message are found beside its punctuation, in any script", () => {
  const found = linksIn([`انظر هنا: ${LINK}، ثم (https://a.example/x).`, "«https://b.example/y»"]);
  for (const link of [LINK, "https://a.example/x", "https://b.example/y"])
    assert.ok(found.has(link), link);
  assert.deepEqual([...linksIn(["no link here"])], []);
});

/** A turn on a real workspace, whose card the test answers. */
async function realTurn(workspace: Workspace, folder: string) {
  const { application, options } = await setup(workspace, folder, () => fakeHarness([]));
  const run = await workspace(startRun(application, "codex"));
  const card = Promise.withResolvers<void>();
  const changed: number[] = [];
  const failed: unknown[] = [];
  const running: JobRunOptions = {
    ...options,
    // As the app adds one, in the browser profile of the application it comes from.
    adds: (adding, from) => workspace(addedIn(`profile of ${JSON.stringify(from)}`, adding)),
    takeFailed: (error: unknown) => failed.push(error),
    changed: (id: number) => {
      changed.push(id);
      if (live.waitingApprovals(application).length > 0) card.resolve();
    },
  };
  const live = approvals(running);
  const ended = new AbortController();
  const propose = turnProposals(
    { options: running, approvals: live },
    { application, run, ended: ended.signal },
    () => true,
    { holdMs: 10_000, awayMs: 10_000, gate: { taken: false } },
  );
  const at = { application, run, live, card: card.promise, changed, failed, propose, ended };
  return { ...at, options: running };
}

void test(
  "a yes on the card makes an application that waits for its person, with no run",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const { application, run, live, card, changed, propose } = await realTurn(workspace, folder);
      await workspace(keepMessage(application, `Line this one up: ${LINK}`));
      const came = propose({ ...GRID, link: LINK }, still());
      await card;
      const [waiting] = live.waitingApprovals(application);
      assert.deepEqual(waiting?.ask, { kind: "application", ...GRID, link: LINK });
      assert.equal((await workspace(listApplications)).length, 1);
      const yes = { run, number: waiting.number, allowed: true };
      assert.equal(await live.answerApproval(application, yes), true);
      const added = await came;
      assert.ok(added.status === "added");
      const made = (await workspace(listApplications)).find(({ id }) => id === added.threadId);
      assert.deepEqual(
        [made?.company, made?.roleTitle, made?.sourceUrl, made?.status],
        [GRID.company, GRID.role, LINK, "needs_you"],
      );
      assert.equal(
        (await workspace(applicationProfiles)).get(added.threadId),
        `profile of ${application}`,
      );
      assert.deepEqual(await workspace(runsOf(added.threadId)), []);
      assert.equal(await workspace(dueTurn(added.threadId)), "job");
      assert.ok(changed.includes(added.threadId));
      assert.deepEqual(await workspace(messagesOf(added.threadId)), []);
      const opened = await workspace(storedJob(added.threadId));
      assert.deepEqual(opened.messages, []);
      assert.ok(made !== undefined && opened.suggestedAt !== undefined);
      assert.ok(opened.suggestedAt >= made.createdAt, "it says when the person added it");
      assert.equal((await workspace(storedJob(application))).suggestedAt, undefined);
      const kept = (await workspace(runsOf(application))).flatMap(({ events }) => events);
      const answer = kept.find((event) => event.kind === "approvalAnswer");
      assert.equal(answer?.added, added.threadId);
      assert.ok(!JSON.stringify(kept).includes("Harbor"), "the run names it by its id alone");
    }),
);

void test(
  "a yes whose application can't be kept says so in the run and to the person, and adds nothing",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const { application, run, live, card, failed, propose } = await realTurn(workspace, folder);
      const came = propose(GRID, still());
      await card;
      await workspace(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`
          CREATE TRIGGER full BEFORE INSERT ON applications
          BEGIN SELECT RAISE(ABORT, 'no room'); END
        `,
        ),
      );
      const yes = { run, number: 1, allowed: true };
      assert.equal(await live.answerApproval(application, yes), false);
      const heard = await came;
      assert.ok(heard.status === "no");
      assert.match(heard.message, /said yes, but ApplyCalm could not add/);
      assert.equal(failed.length, 1);
      assert.equal((await workspace(listApplications)).length, 1);
      const kept = (await workspace(runsOf(application))).flatMap(({ events }) => events);
      assert.deepEqual(
        kept.flatMap((event) => (event.kind === "approvalAnswer" ? [event.answer] : [])),
        ["overtaken"],
      );
    }),
);

void test("the turn's end takes the card back and adds nothing", LIMIT, () =>
  inWorkspace(async (workspace, folder) => {
    const { application, live, card, propose, ended } = await realTurn(workspace, folder);
    const came = propose(GRID, still());
    await card;
    ended.abort();
    assert.equal((await came).status, "no");
    assert.deepEqual(live.waitingApprovals(application), []);
    assert.equal((await workspace(listApplications)).length, 1);
  }),
);

void test(
  "a no holds in the next turn, with another link too, until the person writes again",
  LIMIT,
  () =>
    inWorkspace(async (workspace, folder) => {
      const at = await realTurn(workspace, folder);
      const { application, run, live, options } = at;
      await workspace(keepMessage(application, `Line this one up: ${LINK}`));
      const came = at.propose({ ...GRID, link: LINK }, still());
      await at.card;
      await live.answerApproval(application, { run, number: 1, allowed: false });
      const first = await came;
      assert.ok(first.status === "no");
      const nextTurn = async (before: number) => {
        await workspace(endTurn(before, "ended"));
        const next = await workspace(startRun(application, "codex"));
        await workspace(takeMessages(application));
        const turned = { application, run: next, ended: new AbortController().signal };
        const waits = { holdMs: 1, awayMs: 10_000, gate: { taken: false } };
        const propose = turnProposals({ options, approvals: live }, turned, () => false, waits);
        return { next, propose };
      };
      const second = await nextTurn(run);
      for (const link of [LINK, "https://harbor-grid.example/jobs/8"])
        assert.deepEqual(await second.propose({ ...GRID, link }, still()), first);
      assert.deepEqual(await second.propose({ ...GRID, role: "Engineer" }, still()), {
        status: "waitsForYes",
      });
      await workspace(keepMessage(application, "Line the designer job up after all."));
      const third = await nextTurn(second.next);
      assert.deepEqual(await third.propose(GRID, still()), { status: "waitsForYes" });
    }),
);
