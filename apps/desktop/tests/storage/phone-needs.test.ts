// What an allowed phone is told of by itself: that an application changed, and everything that
// waits on the person. A scripted phone hears it over a real socket (phone-desk.ts), from a real
// workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { recordJob } from "@applycalm/core/applications";
import { askApproval } from "@applycalm/core/approvals";
import { handOff } from "@applycalm/core/fill";
import { askFrame } from "@applycalm/core/frame-ask";
import { forkApplication } from "@applycalm/core/forks";
import { noteHeld } from "@applycalm/core/held-forms";
import { startHelperRun } from "@applycalm/core/helpers";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { askSite, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { setSnoozed } from "@applycalm/core/threads";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { approvedFill, JOB, ORCHARD } from "./approved-fill.ts";
import { setup } from "./job-run-setup.ts";
import { asking, type Desk, newInvite, paired, withPhones } from "./phone-desk.ts";
import { toldAt } from "./phone-view.ts";
import { OWN } from "./stand-in-setup.ts";

const WHY = "Why do you want to work at Orchard Lane?";

/** An application whose agent asked a question, as the desktop's own code would leave it. */
async function asked({ workspace, data }: Desk) {
  const application = await approvedFill(workspace, data, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  const number = await workspace(askQuestion(fill, { question: WHY }));
  await workspace(endRun(fill, "ended"));
  const since = await toldAt(workspace, application, "question");
  const reply = { number, text: "I run a community garden.", save: false };
  const needs: NeedsYou["waiting"][number] = {
    application: String(application),
    company: "Orchard Lane",
    role: "Support Engineer",
    kind: "question",
    key: `question:${fill}`,
    since,
  };
  return { application, answers: () => workspace(answerQuestion(application, reply)), needs };
}

const changed = (application: number) => ({
  type: "jobChanged",
  application: String(application),
});
const list = (...waiting: NeedsYou["waiting"]) => ({ type: "needsYou", waiting });

const named = (application: number) => ({
  application: String(application),
  company: "Orchard Lane",
  role: "Support Engineer",
});

/** A phone the person allows, up to where it heard so. */
async function joins(desk: Desk) {
  const phone = scriptedPhone(await newInvite(desk));
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask("Rana’s phone");
  await desk.access.answer((await asking(desk)).ask, true);
  const heard = [await phone.next(), await phone.next()];
  assert.deepEqual(
    heard.map((one) => (one.type === "pair" ? one.state : one.type)),
    ["waiting", "allowed"],
  );
  return phone;
}

/** A phone that calls again with the key it had, up to where it heard that it is allowed. */
async function callsAgain(desk: Desk, phone: ScriptedPhone) {
  const again = scriptedPhone(await newInvite(desk), phone.own);
  assert.deepEqual(await again.next(), { type: "opened" });
  const heard = await again.next();
  assert.ok(heard.type === "pair" && heard.state === "allowed");
  return again;
}

void test("a phone hears what waits as something new does, and once it is answered that it is at work", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { application, answers, needs } = await asked(desk);
    desk.access.jobChanged(application);
    assert.deepEqual(await phone.next(), changed(application));
    assert.deepEqual(await phone.next(), list(needs));
    // Something else about it changed, and the same question still waits.
    desk.access.jobChanged(application);
    assert.deepEqual(await phone.next(), changed(application));
    await answers();
    desk.access.jobChanged(application);
    assert.deepEqual(await phone.next(), changed(application));
    assert.deepEqual(await phone.next(), { ...list(), atWork: [named(application)] });
  }));

void test("a phone hears the list again while nothing changes, so it knows the computer is there", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    await withPhones(async (desk) => {
      const { phone } = await paired(desk, "Rana’s phone");
      mock.timers.tick(LOOK_MS);
      assert.deepEqual(await phone.next(), list());
      const { application, needs } = await asked(desk);
      desk.access.jobChanged(application);
      assert.deepEqual(await phone.next(), changed(application));
      assert.deepEqual(await phone.next(), list(needs));
      mock.timers.tick(LOOK_MS);
      assert.deepEqual(await phone.next(), list(needs));
    });
  } finally {
    mock.timers.reset();
  }
});

void test("the list names a copy of an application as the computer does, so the two are told apart", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { application } = await asked(desk);
    const made = await desk.workspace(forkApplication(desk.data, application));
    desk.access.jobChanged(made);
    assert.deepEqual(await phone.next(), changed(made));
    const heard = await phone.next();
    assert.ok(heard.type === "needsYou");
    const roles = new Map(heard.waiting.map((one) => [one.application, one.role]));
    assert.equal(roles.get(String(application)), "Support Engineer");
    assert.equal(roles.get(String(made)), "Support Engineer (2)");
  }));

const SITE = "apply.orchard-lane.example";
const PROVIDER = { kind: "provider", provider: "Orchard proxy" } as const;
const handsOver = (reason: "login_required" | "ready_to_submit") => (_: number, run: number) =>
  Effect.andThen(handOff(run, { reason, message: "Over to you." }), endRun(run, "ended"));
/** What a run can leave waiting, and whether only the computer answers it. */
const WAITS = [
  [
    "a command its own setup asks to run",
    "approval",
    true,
    (_: number, run: number) => askApproval(run, { asks: "command" }),
  ],
  [
    "a question of its own setup, which is no question about the form",
    "question",
    true,
    (_: number, run: number) => askApproval(run, { asks: "questions" }),
  ],
  [
    "a provider to agree to",
    "agent",
    true,
    (_: number, run: number) => endRun(run, "failed", PROVIDER),
  ],
  ["a sign-in and Hand back", "form", undefined, handsOver("login_required")],
  [
    "a form held for Send it",
    "form",
    undefined,
    (application: number, run: number) =>
      Effect.andThen(endRun(run, "ended"), noteHeld(application, { form: "4f0c", site: SITE })),
  ],
  [
    "a helper that asks",
    "helper",
    true,
    (_: number, run: number) =>
      startHelperRun(run, { task: "Compare the roles.", harness: "claude", asks: "claude" }),
  ],
  [
    "a form to submit, marked as applied from the phone",
    "ready",
    undefined,
    handsOver("ready_to_submit"),
  ],
  [
    "a turn that failed, with Try again",
    "failed",
    undefined,
    (_: number, run: number) => endRun(run, "failed", { kind: "ended", reason: "stopped" }),
  ],
] as const;

for (const [what, kind, onComputer, leaves] of WAITS)
  void test(`the list says where the person answers ${what}`, () =>
    withPhones(async (desk) => {
      const { phone } = await paired(desk, "Rana’s phone");
      const { workspace, data } = desk;
      const application = await approvedFill(workspace, data, [ORCHARD]);
      const run = await workspace(startRun(application, "codex"));
      await workspace(leaves(application, run));
      desk.access.jobChanged(application);
      assert.deepEqual(await phone.next(), changed(application));
      const heard = await phone.next();
      assert.ok(heard.type === "needsYou");
      const answered = heard.waiting.map((one) => [one.kind, one.onComputer]);
      assert.deepEqual(answered, [[kind, onComputer]]);
    }));

void test("a failed application leaves the list of what needs the person while it waits its turn", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data, turns } = desk;
    const [failed, running] = [
      await approvedFill(workspace, data, [ORCHARD]),
      await approvedFill(workspace, data, [ORCHARD]),
    ];
    await workspace(startRun(running, "codex"));
    const run = await workspace(startRun(failed, "codex"));
    await workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    const [first, other] = [named(failed), named(running)];
    const entry = { why: "turn", room: true } as const;
    const nobody = turns.line;
    // The account's name stays on the computer.
    const [at, agent] = ["2026-12-30T18:00:00.000Z", { ...OWN, accountName: "Work" }];
    const lined = {
      running: String(running),
      pages: 1,
      entries: [{ application: String(failed), ...entry, rests: { agent, at, told: true } }],
    };
    const works = { ...other, working: true } as const;
    const since = await toldAt(workspace, failed, "ended");
    const waiting = { ...first, kind: "failed", key: `ended:${run}`, since } as const;
    for (const [line, heard] of [
      [nobody, { waiting: [waiting], atWork: [other] }],
      [
        lined,
        {
          waiting: [],
          line: { running: other, entries: [{ ...first, ...entry, rests: { at, told: true } }] },
          atWork: [works],
        },
      ],
      [
        { ...nobody, running: String(running) },
        { waiting: [waiting], atWork: [works] },
      ],
    ] as const) {
      turns.line = line;
      desk.access.jobChanged(failed);
      assert.deepEqual(await phone.next(), changed(failed));
      assert.deepEqual(await phone.next(), { type: "needsYou", ...heard });
    }
  }));

void test("a turn whose next step nothing starts waits on the person, once it stood a moment", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data, turns } = desk;
    const application = await approvedFill(workspace, data, [ORCHARD]);
    const last = (await workspace(runsOf(application))).at(-1);
    assert.ok(last);
    await workspace(endRun(last.id, "ended"));
    const hears = async (heard: Partial<NeedsYou>) => {
      assert.deepEqual(await phone.next(), changed(application));
      assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [], ...heard });
    };
    desk.access.jobChanged(application);
    await hears({ atWork: [named(application)] });
    desk.moment();
    await hears({
      waiting: [{ ...named(application), kind: "next", key: `next:${String(last.id)}` }],
    });
    // The person pressed Continue, whose turn has not begun yet.
    turns.busy.add(application);
    desk.access.jobChanged(application);
    await hears({ atWork: [named(application)] });
  }));

void test("an application the person put aside is not among those at work", () =>
  withPhones(async (desk) => {
    const { workspace, data } = desk;
    const [settled, asleep, left] = [
      await approvedFill(workspace, data, [ORCHARD]),
      await approvedFill(workspace, data, [ORCHARD]),
      await approvedFill(workspace, data, [ORCHARD]),
    ];
    await workspace(setSettled(settled, true));
    await workspace(setSnoozed(asleep, "2100-01-01T09:00:00.000Z"));
    const phone = await joins(desk);
    assert.deepEqual(await phone.next(), {
      type: "needsYou",
      waiting: [],
      atWork: [named(left)],
    });
  }));

const DOMAIN = new URL(ORCHARD).hostname;
const routed = (kind: "employer_site" | "board_form") => (run: number) =>
  Effect.andThen(
    proposeRoute(run, { kind, url: ORCHARD, evidence: "The posting leads there." }),
    askSite(run, DOMAIN),
  );

void test("the list says when the site to confirm is a job board's, and no employer's", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data } = desk;
    for (const [asks, otherSite] of [
      [routed("employer_site"), undefined],
      [routed("board_form"), true],
    ] as const) {
      const { application } = await setup(workspace, data, () => fakeHarness([]));
      await workspace(recordJob(data, application, JOB));
      await workspace(asks(await workspace(startRun(application, "codex"))));
      desk.access.jobChanged(application);
      assert.deepEqual(await phone.next(), changed(application));
      const heard = await phone.next();
      assert.ok(heard.type === "needsYou");
      const [first] = heard.waiting;
      assert.deepEqual([first?.kind, first?.otherSite], ["site", otherSite]);
    }
  }));

void test("the list says when the site to confirm is a frame's inside the form's page", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data } = desk;
    const application = await approvedFill(workspace, data, [ORCHARD]);
    const run = await workspace(startRun(application, "codex"));
    await workspace(askFrame(run, "https://forms.orchard-hiring.example/embed/support"));
    desk.access.jobChanged(application);
    assert.deepEqual(await phone.next(), changed(application));
    const heard = await phone.next();
    assert.ok(heard.type === "needsYou");
    assert.deepEqual([heard.waiting[0]?.kind, heard.waiting[0]?.otherSite], ["site", true]);
  }));

/** Whether only the computer answers each thing of the next list `phone` hears. */
async function answeredAt(phone: ScriptedPhone) {
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type === "needsYou") return heard.waiting.map(({ onComputer }) => onComputer);
  }
}

for (const reason of ["login_required", "ready_to_submit"] as const)
  void test(`a form at ${reason} is the computer's alone while the person's own setup is on`, () =>
    withPhones(async (desk) => {
      const { workspace, data, live, access } = desk;
      const application = await approvedFill(workspace, data, [ORCHARD]);
      const run = await workspace(startRun(application, "codex"));
      await workspace(handsOver(reason)(application, run));
      const invite = await newInvite(desk);
      const phone = scriptedPhone(invite);
      assert.deepEqual(await phone.next(), { type: "opened" });
      await phone.ask("Rana’s phone");
      const { ask } = await asking(desk);
      live.ownSetup = true;
      await access.answer(ask, true);
      assert.deepEqual(await answeredAt(phone), [true]);
      live.ownSetup = false;
      access.tabsChanged();
      assert.deepEqual(await answeredAt(phone), [undefined]);
      live.ownSetup = true;
      access.tabsChanged();
      assert.deepEqual(await answeredAt(phone), [true]);
    }));

void test("a phone that connects hears what waits, also what changed while no phone was here", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const first = await asked(desk);
    desk.access.jobChanged(first.application);
    assert.deepEqual(await phone.next(), changed(first.application));
    assert.deepEqual(await phone.next(), list(first.needs));
    phone.leave();
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
    await first.answers();
    const [second, third] = [await asked(desk), await asked(desk)];
    const again = await callsAgain(desk, phone);
    // The one that changed last comes first, as in the sidebar.
    const heard = { ...list(third.needs, second.needs), atWork: [named(first.application)] };
    assert.deepEqual(await again.next(), heard);
  }));

void test("an application the person applied for waits on nothing", () =>
  withPhones(async (desk) => {
    const { application } = await asked(desk);
    await desk.workspace(moveApplication(application, "applied"));
    const { phone } = await paired(desk, "Rana’s phone");
    desk.access.jobChanged(application);
    assert.deepEqual(await phone.next(), changed(application));
  }));

void test("many changes at once are one list, which holds them all", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const first = await asked(desk);
    const second = await asked(desk);
    const release = desk.holdWorkspace();
    for (const { application } of [first, second, first]) desk.access.jobChanged(application);
    for (const { application } of [first, second, first])
      assert.deepEqual(await phone.next(), changed(application));
    release();
    assert.deepEqual(await phone.next(), list(second.needs, first.needs));
    await phone.send({ type: "call", id: 1, name: "getJob", input: "1" });
    assert.deepEqual(await phone.next(), { type: "answer", id: 1, done: false });
  }));

void test("a phone the person did not allow yet hears nothing of any application", () =>
  withPhones(async (desk) => {
    const { application } = await asked(desk);
    const stranger = scriptedPhone(await newInvite(desk));
    assert.deepEqual(await stranger.next(), { type: "opened" });
    desk.access.jobChanged(application);
    await stranger.ask("Another phone");
    const heard = await stranger.next();
    assert.ok(heard.type === "pair" && heard.state === "waiting");
    desk.access.jobChanged(application);
    // Its next word is the answer of the person.
    const { pairing } = await desk.access.view();
    assert.ok(pairing?.state === "asking");
    await desk.access.answer(pairing.ask, false);
    assert.deepEqual(await stranger.next(), { type: "pair", state: "refused" });
  }));

void test("each phone hears of a change, and one that came later hears the whole list", () =>
  withPhones(async (desk) => {
    const { phone: one } = await paired(desk, "Rana’s phone");
    const { phone: two } = await paired(desk, "Rana’s tablet");
    const { application, needs } = await asked(desk);
    desk.access.jobChanged(application);
    for (const phone of [one, two]) {
      assert.deepEqual(await phone.next(), changed(application));
      assert.deepEqual(await phone.next(), list(needs));
    }
    const again = await callsAgain(desk, two);
    assert.deepEqual(await again.next(), list(needs));
    assert.deepEqual(await two.next(), { type: "closed" });
    // The other phone knows the list already.
    desk.access.jobChanged(application);
    assert.deepEqual(await one.next(), changed(application));
  }));
