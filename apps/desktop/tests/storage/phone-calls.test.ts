// What a phone the person allowed may ask of the computer, and what each call does. The calls run
// over a real socket (phone-desk.ts) and in a real workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handOff } from "@applycalm/core/fill";
import { PhoneJob } from "@applycalm/core/phone-link/job";
import { CallName } from "@applycalm/core/phone-link/messages";
import { askQuestion, givenAnswers } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { Schema } from "effect";
import { type Asker, queueOf, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { keepAnswer } from "../../src/main/job-answer.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import {
  CV_PAGE,
  PhoneCalls,
  RENAME_PHONE,
  SET_NOTICES,
  START_LINK,
} from "../../src/main/phone-calls.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { LINE_CHANNELS } from "../../src/shared/waiting-line.ts";
import { CvSwitchesSchema } from "../../src/shared/cv-ask.ts";
import {
  ApplicationIdSchema,
  SiteAnswerSchema,
  WrittenAnswerSchema,
} from "../../src/shared/job.ts";
import { StopJobSchema } from "../../src/shared/stop-job.ts";
import { MoveSchema } from "../../src/shared/record.ts";
import { inTime, scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { CV_CALLS } from "./phone-cvs-setup.ts";
import { FIND_CALLS, givesList, PHONE_ONLY } from "./phone-find-setup.ts";
import { PROFILE_CALLS } from "./phone-profile-setup.ts";
import { type Desk, isAllowed, isRefused, liveWith, paired, withPhones } from "./phone-desk.ts";
import { readOf, viewOf } from "./phone-view.ts";

const WHY = "Why do you want to work at Orchard Lane?";
const ANSWER = "I run a community garden.";

/** A phone whose calls run as the page's own, with a real seat at the live tab that holds nothing. */
const callerWith = (ownSetup: boolean) => ({
  asker: THE_PAGE,
  seat: liveWith({ tabs: [], ownSetup }).sit({
    tell: () => undefined,
    still: () => true,
    failed: (error) => {
      throw error;
    },
  }),
});
const CALLER = callerWith(false);
const readJob = Schema.decodeUnknownSync(PhoneJob);

/** The calls on a tab, which only a phone that holds it may make (phone-seat.e2e.ts). */
const ON_TAB = ["takeControl", "handBack", "sendHeldForm", "goBack", "goForward", "reload"];
/** Every other call of plan part 4, with the channel each reaches. The page's own changes of a CV and of
 * the profile need name no mark a phone showed, so no phone may reach those. */
const ALLOWED: Readonly<Record<string, string>> = {
  ...CV_CALLS,
  ...PROFILE_CALLS,
  ...FIND_CALLS,
  answerQuestion: CHANNELS.answerQuestion,
  answerSite: CHANNELS.answerSite,
  approveCv: CHANNELS.approveCv,
  askCvChanges: CHANNELS.askCvChanges,
  chooseCv: CHANNELS.chooseCv,
  cvPage: CV_PAGE,
  getJob: CHANNELS.getJob,
  goOnWithLine: LINE_CHANNELS.goOn,
  keepCvSwitches: CHANNELS.keepCvSwitches,
  listApplications: CHANNELS.listApplications,
  listCvs: CHANNELS.listCvs,
  moveApplication: CHANNELS.moveApplication,
  moveInLine: LINE_CHANNELS.move,
  openAskedSite: CHANNELS.openAskedSite,
  renamePhone: RENAME_PHONE,
  setNotices: SET_NOTICES,
  // It changes only whether the phone counts as open, so it runs nothing of the page.
  setLooking: "",
  savedCvPdf: CHANNELS.savedCvPdf,
  skipJob: CHANNELS.skipJob,
  startJob: START_LINK,
  startWaiting: LINE_CHANNELS.start,
  stopJob: CHANNELS.stopJob,
  tryJobAgain: CHANNELS.tryJobAgain,
};

/** An application whose fill failed, so a phone may try it again. */
async function failedFill(workspace: Workspace, data: string): Promise<number> {
  const application = await approvedFill(workspace, data, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(endRun(fill, "failed", { kind: "ended", reason: "stopped" }));
  return application;
}

/** Serves `channel` as `handle` in ipc.ts does for the app. */
function serve<T>(
  calls: PhoneCalls,
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => unknown,
): void {
  const handler = checkedHandler(input, run);
  calls.serve(channel, (raw, asker) => handler(true, raw, asker));
}

void test("a phone that holds no tab reaches the other calls of the list alone", () =>
  withPhones(async ({ workspace, data }) => {
    const calls = new PhoneCalls();
    const reached = new Set<string>();
    const failed = await failedFill(workspace, data);
    const seen = await viewOf(workspace, failed);
    const phones = [...PHONE_ONLY, START_LINK, RENAME_PHONE, SET_NOTICES];
    for (const channel of [...Object.values(CHANNELS), ...Object.values(LINE_CHANNELS), ...phones])
      calls.serve(channel, async () => {
        reached.add(channel);
        if (givesList(channel)) return [];
        return channel === CHANNELS.getJob ? seen : undefined;
      });
    const approval = { revision: "a".repeat(64), kept: [], own: false, dropped: [] };
    const held = { tab: 4, form: "4f0c1a52-9d3e-4b7a-8c60-2e5d9b1f7a34" };
    const site = { domain: "jobs.orchard.example", asked: "2026-12-25T08:00:00Z", confirmed: true };
    const input = {
      application: String(failed),
      status: "applied",
      ...held,
      ...approval,
      ...site,
      after: null,
    };
    const refused: string[] = [];
    const heard: Record<string, string | undefined> = {};
    for (const name of CallName.literals) {
      reached.clear();
      const [end] = await Promise.allSettled([
        calls.make({ name, input }, CALLER, readOf(workspace)),
      ]);
      if (end.status === "rejected" && end.reason instanceof Refused) refused.push(name);
      else heard[name] = [...reached].join();
    }
    assert.deepEqual(refused, ON_TAB);
    assert.deepEqual(heard, ALLOWED);
  }));

void test("a phone reads that a form is the computer's while the person's own setup is on", () =>
  withPhones(async ({ workspace, data }) => {
    const calls = new PhoneCalls();
    const application = await approvedFill(workspace, data, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    const handoff = { reason: "login_required", message: "Sign in there." } as const;
    await workspace(handOff(fill, handoff));
    const view = await viewOf(workspace, application);
    calls.serve(CHANNELS.getJob, async () => view);
    const get = { name: "getJob", input: String(application) } as const;
    const onComputer = async (ownSetup: boolean) => {
      const read = readJob(await calls.make(get, callerWith(ownSetup), readOf(workspace)));
      return [read.waits, read.onComputer];
    };
    assert.deepEqual(await onComputer(true), ["form", true]);
    assert.deepEqual(await onComputer(false), ["form", undefined]);
  }));

void test("a phone marks an application as applied and moves it nowhere else", () =>
  withPhones(async ({ workspace }) => {
    const calls = new PhoneCalls();
    const moves: unknown[] = [];
    serve(calls, CHANNELS.moveApplication, MoveSchema, (move) => {
      moves.push(move);
      return true;
    });
    const move = (input: Schema.Json) =>
      calls.make({ name: "moveApplication", input }, CALLER, readOf(workspace));
    for (const status of ["archived", "needsYou", "inbox", "offer"])
      await assert.rejects(move({ application: "1", status }));
    assert.equal(await move({ application: "1", status: "applied", fromRow: true }), true);
    assert.deepEqual(moves, [{ application: "1", status: "applied" }]);
  }));

void test("a phone answers a site card, and changes no answer about a government portal", () =>
  withPhones(async ({ workspace }) => {
    const calls = new PhoneCalls();
    const answers: unknown[] = [];
    serve(calls, CHANNELS.answerSite, SiteAnswerSchema, (answer) => {
      answers.push(answer);
    });
    const first = {
      application: "1",
      domain: "vacancies.gov.qz",
      asked: "2026-12-25T08:00:00.000Z",
      confirmed: true,
    };
    const input = { ...first, change: true };
    await calls.make({ name: "answerSite", input }, CALLER, readOf(workspace));
    // As a first answer it finds no card waiting, so the workspace refuses it (runs.ts).
    assert.deepEqual(answers, [first]);
  }));

void test("a phone's switches name the changes they are of, and ones that name none are refused", () =>
  withPhones(async ({ workspace }) => {
    const calls = new PhoneCalls();
    const kept: unknown[] = [];
    serve(calls, CHANNELS.keepCvSwitches, CvSwitchesSchema, (switches) => {
      kept.push(switches);
    });
    const keep = (input: Schema.Json) =>
      calls.make({ name: "keepCvSwitches", input }, CALLER, readOf(workspace));
    await assert.rejects(keep({ application: "1", dropped: [0] }));
    const switches = { application: "1", revision: "a".repeat(64), dropped: [0] };
    await keep(switches);
    assert.deepEqual(kept, [switches]);
  }));

void test("a phone's Stop names the turn at work, and one that names none is refused", () =>
  withPhones(async ({ workspace }) => {
    const calls = new PhoneCalls();
    const stops: unknown[] = [];
    serve(calls, CHANNELS.stopJob, StopJobSchema, (stop) => {
      stops.push(stop);
    });
    const stop = (input: Schema.Json) =>
      calls.make({ name: "stopJob", input }, CALLER, readOf(workspace));
    for (const input of [{ application: "1", turnId: null }, { application: "1" }])
      await assert.rejects(stop(input));
    await stop({ application: "1", turnId: 7 });
    assert.deepEqual(stops, [{ application: "1", turnId: 7 }]);
  }));

/** Serves the answer to a question as the app does. */
function servesAnswers({ access, calls, data, workspace }: Desk) {
  const answering = oneAtATime();
  const [came, over] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const services = {
    workspace,
    files: { folder: data },
    changed: access.jobChanged.bind(access),
    actionFailed: assert.ifError,
  };
  serve(calls, CHANNELS.answerQuestion, WrittenAnswerSchema, (given, asker) => {
    came.resolve();
    return keepAnswer(services, queueOf(answering, asker), given).finally(over.resolve);
  });
  return {
    /** Lets no answer be kept until what it answers is called. */
    hold: () => {
      const hold = Promise.withResolvers<void>();
      void answering.inTurn(() => hold.promise);
      return hold.resolve;
    },
    /** The first answer reached the computer, and the computer is done with it. */
    came: () => inTime(came.promise),
    over: () => inTime(over.promise),
  };
}

/** An application whose agent asked WHY, and the answer to it. */
async function asked({ workspace, data }: Desk) {
  const application = await approvedFill(workspace, data, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  const number = await workspace(askQuestion(fill, { question: WHY }));
  await workspace(endRun(fill, "ended"));
  const input = { application: String(application), number, text: ANSWER, save: false };
  const call = { type: "call", name: "answerQuestion", input } as const;
  const given = async () =>
    (await workspace(givenAnswers(application))).map(({ answer }) => answer);
  return { application, call, given };
}

/** What `phone` hears up to the answer of call `id`, and the answer. */
async function answerOf(phone: ScriptedPhone, id: number) {
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type === "answer" && heard.id === id) return heard;
  }
}

void test("a phone's answer is kept as the person's own", () =>
  withPhones(async (desk) => {
    servesAnswers(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, given } = await asked(desk);
    await phone.send({ ...call, id: 4 });
    const kept = { type: "answer", id: 4, done: true, value: { kept: true } };
    assert.deepEqual(await answerOf(phone, 4), kept);
    assert.deepEqual(await given(), [ANSWER]);
  }));

void test("a call with input the page may not send either does nothing", () =>
  withPhones(async (desk) => {
    servesAnswers(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, given } = await asked(desk);
    const bad = [{ ...call.input, text: "" }, { ...call.input, application: "../1" }, "1", null];
    for (const [at, input] of bad.entries()) {
      await phone.send({ ...call, id: at + 1, input });
      assert.deepEqual(await answerOf(phone, at + 1), { type: "answer", id: at + 1, done: false });
    }
    assert.deepEqual(await given(), []);
  }));

void test("a phone removed while its call waits has done nothing", () =>
  withPhones(async (desk) => {
    const answers = servesAnswers(desk);
    const { phone } = await paired(desk, "Lost phone");
    const { call, given } = await asked(desk);
    const release = answers.hold();
    await phone.send({ ...call, id: 4 });
    await answers.came();
    const [listed] = (await desk.access.view()).phones;
    await desk.access.remove(Number(listed?.id));
    release();
    await isRefused(phone);
    await answers.over();
    assert.deepEqual(await given(), []);
  }));

void test("a call that waits as Phone access goes off has done nothing, also once it is on again", () =>
  withPhones(async (desk) => {
    const answers = servesAnswers(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, given } = await asked(desk);
    const release = answers.hold();
    await phone.send({ ...call, id: 4 });
    await answers.came();
    await desk.access.turn(false);
    await desk.access.turn(true);
    release();
    assert.deepEqual(await phone.next(), { type: "closed" });
    await answers.over();
    assert.deepEqual(await given(), []);
  }));

void test("an answer given as the phone's network goes is kept", () =>
  withPhones(async (desk) => {
    const answers = servesAnswers(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, given } = await asked(desk);
    const release = answers.hold();
    await phone.send({ ...call, id: 4 });
    await answers.came();
    phone.leave();
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
    release();
    await answers.over();
    assert.deepEqual(await given(), [ANSWER]);
  }));

void test("an answer that waits as the app quits is kept, as the page's own is", () =>
  withPhones(async (desk) => {
    const answers = servesAnswers(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, given } = await asked(desk);
    const release = answers.hold();
    await phone.send({ ...call, id: 4 });
    await answers.came();
    await desk.access.quit();
    release();
    await answers.over();
    assert.deepEqual(await given(), [ANSWER]);
  }));

void test("a call that has not begun as the app quits does nothing", () =>
  withPhones(async (desk) => {
    let came = 0;
    serve(desk.calls, CHANNELS.skipJob, ApplicationIdSchema, () => {
      came += 1;
    });
    const { phone, invite } = await paired(desk, "Rana’s phone");
    const letGo = desk.holdWorkspace();
    // The look for who this is waits, and what comes after it waits behind it.
    assert.deepEqual(await scriptedPhone(invite).next(), { type: "opened" });
    await phone.send({ type: "call", id: 1, name: "skipJob", input: "1" });
    // By the time another caller is through, the call has reached the computer too.
    assert.deepEqual(await scriptedPhone(invite).next(), { type: "opened" });
    const quitting = desk.access.quit();
    letGo();
    await quitting;
    assert.equal(came, 0);
  }));

void test("a phone that connects again has no more calls at once than before", () =>
  withPhones(async (desk) => {
    const hold = Promise.withResolvers<string>();
    let came = 0;
    const all = Promise.withResolvers<void>();
    serve(desk.calls, CHANNELS.skipJob, ApplicationIdSchema, () => {
      came += 1;
      if (came === 8) all.resolve();
      return hold.promise;
    });
    const { phone, invite } = await paired(desk, "Rana’s phone");
    const skip = { type: "call", name: "skipJob", input: "1" } as const;
    for (let id = 1; id <= 8; id += 1) await phone.send({ ...skip, id });
    await inTime(all.promise);
    const later = scriptedPhone(invite, phone.own);
    assert.deepEqual(await later.next(), { type: "opened" });
    await isAllowed(later);
    await later.send({ ...skip, id: 1 });
    assert.deepEqual(await later.next(), { type: "answer", id: 1, done: false });
    assert.equal(came, 8);
    hold.resolve("skipped");
  }));

void test("more calls at once than a person makes are refused, and the rest are answered", () =>
  withPhones(async (desk) => {
    const hold = Promise.withResolvers<string>();
    serve(desk.calls, CHANNELS.skipJob, ApplicationIdSchema, () => hold.promise);
    const { phone } = await paired(desk, "Rana’s phone");
    for (let id = 1; id <= 9; id += 1)
      await phone.send({ type: "call", id, name: "skipJob", input: "1" });
    assert.deepEqual(await phone.next(), { type: "answer", id: 9, done: false });
    hold.resolve("skipped");
    const answers = [];
    for (let id = 1; id <= 8; id += 1) answers.push(await phone.next());
    assert.deepEqual(
      answers,
      [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ type: "answer", id, done: true, value: "skipped" })),
    );
    await phone.send({ type: "call", id: 10, name: "skipJob", input: "1" });
    assert.equal((await answerOf(phone, 10)).done, true);
  }));

void test("a phone gets the approved CV's file, and is told when it is too large to send", () =>
  withPhones(async (desk) => {
    const files = new Map([
      ["1", new TextEncoder().encode("%PDF-1.7 made up")],
      ["2", new Uint8Array(5_000_000)],
    ]);
    serve(desk.calls, CHANNELS.savedCvPdf, ApplicationIdSchema, (id) => files.get(id));
    const { phone } = await paired(desk, "Rana’s phone");
    await phone.send({ type: "call", id: 1, name: "savedCvPdf", input: "1" });
    const value = Buffer.from("%PDF-1.7 made up").toString("base64");
    assert.deepEqual(await phone.next(), { type: "answer", id: 1, done: true, value });
    await phone.send({ type: "call", id: 2, name: "savedCvPdf", input: "2" });
    assert.deepEqual(await phone.next(), { type: "answer", id: 2, done: false });
  }));
