// The side chat beside an application's turns (ARCHITECTURE §3.7). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteApplication } from "@applycalm/core/delete";
import { helpersOf } from "@applycalm/core/helpers";
import { queuedMessages } from "@applycalm/core/messages";
import { addRunEvent, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { runAgent } from "../../src/main/run-agent.ts";
import { JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer } from "./job-run-setup.ts";
import { type Beside, besideIn, onSite, takeBack } from "./side-chat-setup.ts";

const PAY = "Does the posting name the pay?";
const HOURS = "And the hours?";
const OPUS = { agent: { cli: "claude", model: "claude/opus" }, to: "claude" } as const;

const cue = () => Promise.withResolvers<void>();

void test("a question is answered on the application's own agent, locked down, apart from its feed", () =>
  besideIn({ says: "It names no pay." }, async (at) => {
    assert.equal(await at.ask(PAY), "asked");
    await at.settled();
    assert.deepEqual(await at.chat(), [
      { state: "answered", why: null, answer: "It names no pay." },
    ]);
    assert.deepEqual(at.made, [{ ownSetup: false, picked: { home: undefined } }]);
    assert.deepEqual(await at.workspace(runsOf(at.application)), []);
    assert.deepEqual(await at.workspace(helpersOf(at.application)), []);
    assert.deepEqual(await at.workspace(queuedMessages(at.application)), []);
    // The feed, the notices and a paired phone hear nothing of it.
    assert.deepEqual(at.heard, { application: 0, side: 2 });
  }));

void test("another model answers when the notice named who receives the words, and only then", () =>
  besideIn({ says: "Yes." }, async (at) => {
    assert.equal(await at.ask(PAY, { ...OPUS, to: "codex:own" }), "changed");
    assert.equal(await at.ask(PAY, { to: "claude" }), "changed");
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask(PAY, OPUS), "asked");
    await at.settled();
    assert.deepEqual(at.made, [{ ownSetup: false, picked: { cliModel: "claude/opus" } }]);
  }));

void test("before the site is confirmed it is told no job text, CV or saved answer", () =>
  besideIn({ says: "I can't see the posting yet." }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    const [turn] = at.turns;
    assert.ok(turn);
    assert.match(turn.task, /"detailsGiven":false/);
    assert.ok(turn.task.endsWith(PAY));
    for (const held of ['"job"', '"cv"', '"savedAnswers"']) assert.ok(!turn.task.includes(held));
  }));

void test("once it is, it is told the job, the CV and the answers an agent may have", () =>
  besideIn({ says: "Four weeks." }, async (at) => {
    await onSite(at);
    await at.ask("What notice did I save?");
    await at.settled();
    const [turn] = at.turns;
    assert.ok(turn);
    assert.match(turn.task, /"detailsGiven":true/);
    assert.ok(turn.task.includes(JOB.description));
    assert.ok(turn.task.includes("Support engineer who answers growers."));
    assert.ok(turn.task.includes('"What is your notice period?","answer":"Four weeks","language"'));
    // The passport number the person saved is in none of it.
    assert.ok(!turn.task.includes("X1234567"));
    // Its tools read. None writes, asks the person or reaches a page.
    assert.match(turn.prompt, /read-only/);
  }));

void test("a question reads the ones before it, and those told on a site taken back stay out", () =>
  besideIn({ says: "Four weeks." }, async (at) => {
    await at.ask("Who is the employer?");
    await at.settled();
    await onSite(at);
    await at.ask("What notice did I save?");
    await at.settled();
    await at.ask("Is that long?");
    await at.settled();
    assert.match(at.turns.at(-1)?.task ?? "", /What notice did I save\?.*Four weeks/s);
    await takeBack(at);
    await at.ask("And now?");
    await at.settled();
    const last = at.turns.at(-1)?.task ?? "";
    assert.ok(last.includes("Who is the employer?"));
    assert.ok(!last.includes("What notice did I save?"));
  }));

void test("a site taken back as the agent starts keeps what it gives from the agent", async () => {
  const [starting, up] = [cue(), cue()];
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await besideIn({ starts, says: "Too late." }, async (at) => {
    await onSite(at);
    await at.ask(PAY);
    await starting.promise;
    await takeBack(at);
    up.resolve();
    await at.settled();
    assert.deepEqual(await at.chat(), [{ state: "failed", why: "siteTakenBack", answer: null }]);
  });
});

void test("a site taken back as the question's session starts ends the question", () =>
  besideIn({ waits: true }, async (at) => {
    await onSite(at);
    await at.ask(PAY);
    // The session makes its folder and its tools now.
    await takeBack(at);
    assert.deepEqual(await at.chat(), [{ state: "failed", why: "siteTakenBack", answer: null }]);
  }));

void test("a question already told what a site gives ends once the site is taken back", async () => {
  const told = cue();
  const starts = async () => told.resolve();
  await besideIn({ starts, waits: true }, async (at) => {
    await onSite(at);
    await at.ask(PAY);
    await told.promise;
    await takeBack(at);
    assert.deepEqual(await at.chat(), [{ state: "failed", why: "siteTakenBack", answer: null }]);
  });
});

void test("a site taken back leaves a question of an application that never had one", () =>
  besideIn({ says: "I can't see the posting yet." }, async (at) => {
    await at.ask(PAY);
    // The first call after the question is kept is the read of what its agent may be told.
    const reading = at.holdNext();
    await reading.reached.promise;
    await at.jobs.siteTakenBack();
    reading.released.resolve();
    await at.settled();
    assert.equal((await at.chat())[0]?.state, "answered");
  }));

/** Asks PAY, and confirms the site before the agent of that question has read what it is told. */
async function confirmsMeanwhile(at: Beside): Promise<void> {
  await at.ask(PAY);
  // The first call after the question is kept is the read of what its agent is told.
  const reading = at.holdNext();
  await reading.reached.promise;
  await onSite(at);
  reading.released.resolve();
}
const DETAILS = [JOB.description, "Four weeks", new URL(ORCHARD).host];

void test("a site confirmed while a question is made gives its agent all of the details or none", () =>
  besideIn({ says: "Four weeks is long." }, async (at) => {
    await confirmsMeanwhile(at);
    await at.settled();
    const { task = "" } = at.turns[0] ?? {};
    const given = task.includes('"detailsGiven":true');
    assert.deepEqual(
      DETAILS.map((held) => task.includes(held)),
      DETAILS.map(() => given),
    );
    // Its answer goes along to no later question once the site is taken back.
    await takeBack(at);
    await at.ask(HOURS);
    await at.settled();
    const { task: later = PAY } = at.turns[1] ?? {};
    for (const held of [...DETAILS, PAY]) assert.ok(!later.includes(held));
  }));

void test("a question at work that was told a site confirmed since ends as that is taken back", async () => {
  const told = cue();
  const starts = async () => told.resolve();
  await besideIn({ starts, waits: true }, async (at) => {
    await confirmsMeanwhile(at);
    await told.promise;
    await takeBack(at);
    assert.deepEqual(await at.chat(), [{ state: "failed", why: "siteTakenBack", answer: null }]);
  });
});

void test("after a site is taken back no agent is told what one said with the CV in hand", () =>
  besideIn({ says: "I can't see the CV." }, async (at) => {
    const { workspace, application } = at;
    const first = await workspace(startRun(application, "codex"));
    const [found, said] = ["This is the employer's own page.", "Your CV names Lumen Maps."];
    await workspace(proposeRoute(first, { kind: "employer_site", url: ORCHARD, evidence: found }));
    await workspace(endRun(first, "ended"));
    await onSite(at);
    const fit = await workspace(startRun(application, "codex"));
    await workspace(addRunEvent(fit, { kind: "step", step: "openedJob", detail: ORCHARD }));
    await workspace(addRunEvent(fit, { kind: "agent", text: said }));
    await workspace(endRun(fit, "ended"));
    await at.ask(PAY, OPUS);
    await at.settled();
    assert.ok(at.turns[0]?.task.includes(said));
    await takeBack(at);
    await at.ask(PAY, OPUS);
    await at.settled();
    const { task = "" } = at.turns[1] ?? {};
    assert.ok(task.includes(found));
    for (const held of [said, "Four weeks", "What is your notice period?"])
      assert.ok(!task.includes(held));
  }));

void test("the turn at work, its Stop and the side chat's own Stop leave each other alone", async () => {
  const begun = cue();
  const starts = async () => begun.resolve();
  await besideIn({ starts, waits: true }, async (at) => {
    const turn = at.jobs.turnThenFit({
      application: at.application,
      link: LINK,
      turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: emptyServer,
    });
    await begun.promise;
    assert.equal(await at.ask(PAY), "asked");
    assert.equal(await at.ask(HOURS), "busy");
    await at.jobs.sideChats.stopOne(at.application, await at.last());
    assert.deepEqual(await at.chat(), [{ state: "stopped", why: null, answer: null }]);
    assert.ok(at.jobs.working(at.application));
    await at.ask(HOURS);
    await at.jobs.stop(at.application);
    await turn;
    assert.deepEqual(
      (await at.chat()).map(({ state }) => state),
      ["stopped", "working"],
    );
  });
});

void test("a quit ends the question as cut off by it, and nothing is asked after", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.quit();
    assert.deepEqual(await at.chat(), [{ state: "appClosed", why: null, answer: null }]);
    assert.equal(await at.ask(PAY), "changed");
    assert.equal((await at.chat()).length, 1);
  }));

void test("a delete of the application waits for the question's end, and takes the chat with it", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.remove(at.application, async () => {
      assert.deepEqual(await at.chat(), [{ state: "stopped", why: null, answer: null }]);
      await at.workspace(deleteApplication(at.folder, at.application, `${at.folder}-aside`));
    });
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask(PAY).catch(() => "gone"), "gone");
  }));

void test("a deleted side chat stops its question, and the next one starts anew", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    await at.jobs.sideChats.clear(at.application);
    assert.deepEqual(await at.chat(), []);
    assert.equal(await at.ask(HOURS), "asked");
    assert.deepEqual(await at.chat(), [{ state: "working", why: null, answer: null }]);
  }));

void test("the agent of a question after a delete reads none of what was deleted", () =>
  besideIn({ says: "It names no pay." }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    await at.ask(HOURS);
    await at.settled();
    assert.match(at.turns[1]?.task ?? "", /It names no pay\./);
    await at.jobs.sideChats.clear(at.application);
    await at.ask(HOURS);
    await at.settled();
    assert.equal(at.turns.length, 3);
    const { task = "" } = at.turns[2] ?? {};
    assert.ok(task.endsWith(HOURS));
    assert.match(task, /"earlier":\[\]/);
    for (const gone of [PAY, "It names no pay."]) assert.ok(!task.includes(gone));
  }));

void test("a side chat takes no question while it is being deleted", () =>
  besideIn({ says: "It names no pay." }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    const { sideChats } = at.jobs;
    const own = runAgent(at.folder, { language: "en", appearance: "light" }, undefined);
    const deleting = sideChats.clear(at.application);
    assert.equal(await sideChats.ask(at.application, HOURS, own), "deleting");
    await deleting;
    assert.deepEqual(await at.chat(), []);
    assert.equal(await sideChats.ask(at.application, HOURS, own), "asked");
    await at.settled();
    assert.equal((await at.chat()).length, 1);
  }));

void test("a side chat takes no question until what is left of the deleted one is wiped", () =>
  besideIn({ says: "It names no pay." }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    const own = runAgent(at.folder, { language: "en", appearance: "light" }, undefined);
    const deleting = at.jobs.sideChats.clear(at.application);
    const removing = at.holdNext();
    await removing.reached.promise;
    const wiping = at.holdNext();
    removing.released.resolve();
    await Promise.race([wiping.reached.promise, deleting]);
    assert.deepEqual(await at.chat(), []);
    const early = at.jobs.sideChats.ask(at.application, HOURS, own);
    wiping.released.resolve();
    assert.equal(await early, "deleting");
    await deleting;
    assert.equal(await at.jobs.sideChats.ask(at.application, HOURS, own), "asked");
    await at.settled();
  }));

void test("a Stop ends the question it names, and leaves the one asked since", () =>
  besideIn({ waits: true }, async (at) => {
    await at.ask(PAY);
    const first = await at.last();
    // Asked as the page hears that the first is over, while its session still cleans up.
    const next = Promise.withResolvers<string>();
    at.onNextChange(() => next.resolve(at.ask(HOURS)));
    await at.jobs.sideChats.stopOne(at.application, first);
    assert.equal(await next.promise, "asked");
    await at.jobs.sideChats.stopOne(at.application, first);
    const states = (await at.chat()).map(({ state }) => state);
    assert.deepEqual(states, ["stopped", "working"]);
  }));

void test("a provider that needs a yes first gets no question, and the side chat says so", () => {
  const provider = { name: "Amazon Bedrock", address: null, backend: "bedrock" };
  return besideIn({ fails: new ProviderNotConfirmed(provider) }, async (at) => {
    await at.ask(PAY);
    await at.settled();
    assert.deepEqual(await at.chat(), [
      { state: "failed", why: "providerUnconfirmed", answer: null },
    ]);
  });
});

const refuseEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_end BEFORE UPDATE OF state ON side_questions
              BEGIN SELECT RAISE(ABORT, 'Cannot save the end'); END`;
});
const allowEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TRIGGER refuse_end`;
});

void test("a question whose end could not be saved is ended by the next Stop", () =>
  besideIn({ says: "No." }, async (at) => {
    await at.workspace(refuseEnds);
    await at.ask(PAY);
    const id = await at.last();
    await assert.rejects(at.jobs.sideChats.stopOne(at.application, id));
    assert.deepEqual((await at.chat())[0]?.state, "working");
    assert.equal(at.unsaved.length, 1);
    assert.equal(await at.ask(PAY), "busy");
    await at.workspace(allowEnds);
    await at.jobs.sideChats.stopOne(at.application, id);
    assert.deepEqual((await at.chat())[0]?.state, "stopped");
    assert.equal(await at.ask(PAY), "asked");
  }));
