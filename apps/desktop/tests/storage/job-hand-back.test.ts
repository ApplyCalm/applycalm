// Fill the form again, pressed on a form whose page is gone (Next 888): the fill it makes due, and
// what a Stop that comes first leaves behind. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { statusOf } from "@applycalm/core/applications";
import { handOff } from "@applycalm/core/fill";
import { dueTurn } from "@applycalm/core/fit";
import { forkApplication } from "@applycalm/core/forks";
import {
  endRun,
  listConfirmedSites,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import {
  appliedByItself,
  lastMoveOf,
  noteMaybeSent,
  noteNotArrived,
} from "@applycalm/core/sent-forms";
import { noteHeld, noteHeldEnded, noteLetGo, noteNotApplication } from "@applycalm/core/held-forms";
import { HandBack, type HandBackChoice, parseHandBack } from "@applycalm/core/phone-link/live-tab";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { PhoneCalls } from "../../src/main/phone-calls.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { readOf } from "./phone-view.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { appHeldLines } from "../../src/main/held-lines.ts";
import { heldJournal } from "../../src/main/held-journal.ts";
import { requestOrder } from "../../src/main/job-request-order.ts";
import { started as startDesk } from "./phone-line-setup.ts";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { filledAgain, handedBack } from "../../src/main/job-hand-back.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill } from "./approved-fill.ts";
import { type Desk, withPhones } from "./phone-desk.ts";

const FORM = "https://jobs.orchard.example/garden-planner/apply";

/** An application whose form was handed over as ready, on a page that is gone. */
async function gone(workspace: Workspace, folder: string) {
  const application = await approvedFill(workspace, folder, [FORM]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(handOff(fill, { reason: "ready_to_submit", message: "Read it." }));
  await workspace(endRun(fill, "ended"));
  return application;
}

/** Presses the button, where the request `stands` once its place in the queue comes. */
async function press(workspace: Workspace, application: number, stands: boolean) {
  const started: number[] = [];
  const runs = {
    handBack: async (id: number, ready: () => Promise<unknown>) => {
      if ((await ready()) !== undefined) started.push(id);
    },
  };
  const services = { runs, workspace, changed: () => undefined, formTab: () => undefined };
  const how = await filledAgain(
    services,
    String(application),
    async (_id, step) => step(Object.assign(() => stands, { unsent: () => true })),
    THE_PAGE,
  );
  return { how, started };
}

const kinds = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application))).flatMap((run) => run.events).map(({ kind }) => kind);

void test("the press makes the fill due and starts it, and a Stop before its turn leaves all as it was", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    assert.deepEqual(await press(workspace, application, false), { how: "done", started: [] });
    assert.equal((await kinds(workspace, application)).includes("formGone"), false);
    assert.equal(await workspace(statusOf(application)), "ready");
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "done", started: [application] });
    assert.equal((await kinds(workspace, application)).at(-1), "formGone");
    assert.equal(await workspace(dueTurn(application)), "fill");
  }));

void test("no fill starts on a site whose yes the person took back", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    for (const { id } of await workspace(listConfirmedSites))
      await workspace(revokeConfirmedSite(id));
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "notConfirmed", started: [] });
    assert.equal(await workspace(dueTurn(application)), "none");
  }));

void test("another application sent for the job is named as what holds the fill back", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    const copy = await workspace(forkApplication(data, application));
    await workspace(moveApplication(copy, "applied"));
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "otherSent", started: [] });
    assert.equal(await workspace(dueTurn(application)), "none");
  }));

const fail = (error: unknown) => {
  throw error;
};
const changed = () => undefined;

async function afterSend(desk: Desk, signal: AbortSignal) {
  const { workspace } = desk;
  const app = await startDesk(desk, signal, false);
  const id = await approvedFill(workspace, app.folder, [FORM]);
  const fill = await workspace(startRun(id, "codex"));
  await workspace(handOff(fill, { reason: "button_needs_human", message: "Check the form." }));
  await workspace(endRun(fill, "ended"));
  const runs = app.jobs;
  const held = appHeldLines(() => runs, {
    workspace,
    changed,
    failed: fail,
    journal: heldJournal(app.folder),
  });
  const services = {
    runs,
    workspace,
    changed,
    held,
    actionFailed: fail,
    settings: (): Settings => ({ language: "en", appearance: "light" }),
    formTab: () => undefined,
  };
  const order = requestOrder(runs, runs.moves);
  const application = String(id);
  const give = (choice?: HandBackChoice) =>
    handedBack(services, choice ? { application, choice } : application, order, THE_PAGE);
  const ask = async () => {
    const answer = await give();
    assert.ok(answer && typeof answer === "object");
    return answer.question;
  };
  let freed = false;
  const over = app.line.holds(app.first);
  const free = () => {
    if (!freed) over();
    freed = true;
  };
  const close = async () => {
    await app.line.remove(id);
    free();
    await app.line.next();
    await held.quit();
  };
  return { id, give, ask, line: app.line, close, free, app, order, services };
}

void test("Hand back asks before queuing a fill when the application may have arrived", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, give, line, close } = await afterSend(desk, t.signal);
    try {
      await workspace(noteMaybeSent(id, "jobs.orchard.example"));
      assert.equal(await workspace(dueTurn(id)), "fill");
      assert.equal(await workspace(statusOf(id)), "needs_you");
      const question = await give();
      assert.equal(line.waits(id), false);
      assert.equal(await workspace(statusOf(id)), "needs_you");
      assert.ok(question);
    } finally {
      await close();
    }
  }));

const SITE = "jobs.orchard.example";

void test("Continue filling is for one send only and leaves its history alone", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, give, ask, line, close } = await afterSend(desk, t.signal);
    try {
      await workspace(noteMaybeSent(id, SITE));
      const first = await ask();
      assert.equal(await give({ question: first, answer: "cancel" }), undefined);
      assert.equal(await give({ question: first, answer: "fill" }), "changed");
      assert.equal(line.waits(id), false);
      assert.equal(await workspace(statusOf(id)), "needs_you");
      const question = await ask();
      const before = await workspace(runsOf(id));
      assert.equal(await give({ question, answer: "fill" }), undefined);
      assert.equal(line.waits(id), true);
      assert.equal(await workspace(statusOf(id)), "in_progress");
      assert.deepEqual(await workspace(runsOf(id)), before);
      assert.equal(await give({ question, answer: "applied" }), "changed");
      assert.equal(await workspace(statusOf(id)), "in_progress");
    } finally {
      await close();
    }
  }));

void test("It arrived moves the application to Applied without giving the agent a turn", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, give, ask, line, app, close } = await afterSend(desk, t.signal);
    try {
      await workspace(noteMaybeSent(id, SITE));
      const question = await ask();
      assert.equal(await give({ question, answer: "applied" }), undefined);
      assert.equal(await workspace(statusOf(id)), "applied");
      assert.equal(line.waits(id), false);
      assert.equal(app.tasks(), 0);
      assert.equal(app.jobs.moves.get(id), 1);
    } finally {
      await close();
    }
  }));

void test("a different form, a Stop, a press in the page and a later receipt each retire the question", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, give, ask, order, line, close } = await afterSend(desk, t.signal);
    try {
      await workspace(noteMaybeSent(id, SITE));
      const first = await ask();
      await workspace(noteHeld(id, { form: "second", site: SITE }));
      await workspace(noteLetGo(id, "second"));
      assert.equal(await give({ question: first, answer: "applied" }), "changed");
      const second = await ask();
      await order.stop({ application: String(id), turnId: undefined });
      assert.equal(await give({ question: second, answer: "fill" }), "changed");
      const third = await ask();
      await line.used(id);
      assert.equal(await give({ question: third, answer: "fill" }), "changed");
      const fourth = await ask();
      await workspace(appliedByItself(id, SITE, await workspace(lastMoveOf(id))));
      assert.equal(await give({ question: fourth, answer: "fill" }), "changed");
      assert.equal(line.waits(id), false);
      assert.equal(await workspace(statusOf(id)), "applied");
    } finally {
      await close();
    }
  }));

void test("a held send with no answer asks, a correction and an unsent form do not", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, give, ask, line, close } = await afterSend(desk, t.signal);
    try {
      await workspace(noteMaybeSent(id, SITE));
      await workspace(noteNotArrived(id));
      await workspace(noteHeld(id, { form: "gone", site: SITE }));
      await workspace(noteLetGo(id, "gone"));
      await workspace(noteHeldEnded(id, { form: "gone", sent: false, noAnswer: true }));
      const question = await ask();
      await workspace(noteNotApplication(id, ["gone"]));
      assert.equal(await give({ question, answer: "fill" }), "changed");
      await workspace(noteHeld(id, { form: "failed", site: SITE }));
      await workspace(noteLetGo(id, "failed"));
      await workspace(noteHeldEnded(id, { form: "failed", sent: false }));
      assert.equal(await give(), undefined);
      assert.equal(line.waits(id), true);
    } finally {
      await close();
    }
  }));

void test("a Stop while Hand back waits for a held note still prevents a new turn", (t) =>
  withPhones(async (desk) => {
    const { id, give, order, services, line, close } = await afterSend(desk, t.signal);
    const release = Promise.withResolvers<void>();
    try {
      const writing = services.held.betweenNotes(() => release.promise);
      const returning = give();
      await order.stop({ application: String(id), turnId: undefined });
      release.resolve();
      await Promise.all([writing, returning]);
      assert.equal(line.waits(id), false);
      assert.equal(await desk.workspace(statusOf(id)), "needs_you");
    } finally {
      release.resolve();
      await close();
    }
  }));

void test(
  "Continue filling cannot start on a later send once its turn in the line comes",
  { timeout: 10000 },
  (t) =>
    withPhones(async (desk) => {
      const { workspace } = desk;
      const { id, give, ask, app, line, close, free } = await afterSend(desk, t.signal);
      try {
        await workspace(noteMaybeSent(id, SITE));
        const before = await app.count(id);
        assert.equal(await give({ question: await ask(), answer: "fill" }), undefined);
        assert.equal(line.waits(id), true);
        await workspace(noteMaybeSent(id, "other.orchard.example"));
        free();
        await line.next();
        await app.quiet();
        assert.equal(await app.count(id), before);
        assert.equal(await workspace(statusOf(id)), "needs_you");
      } finally {
        await close();
      }
    }),
);

const tab = 9401;
const unusedPhone = async () => assert.fail("This call never asks for another tab");

void test("a phone keeps the tab through the question and Cancel, then loses its say on removal", (t) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { id, order, services, close, line } = await afterSend(desk, t.signal);
    const calls = new PhoneCalls();
    const run = checkedHandler(HandBack, (input, asker) =>
      handedBack(services, input, order, asker),
    );
    calls.serve(CHANNELS.handBack, (input, who) => run(true, input, who), "afterAnswer");
    let allowed = true;
    let held = true;
    const seat = {
      takes: unusedPhone,
      moves: unusedPhone,
      holdsOneOf: () => held,
      holds: (seen: number, job?: number) =>
        held && seen === tab && (job === undefined || job === id),
      givesBack: () => {
        held = false;
      },
      ownSetup: false,
      looks: () => undefined,
    };
    const asker = phoneAsker(() => allowed, 41);
    const ask = async (choice?: HandBackChoice) => {
      const input = { tab, application: String(id), ...(choice ? { choice } : {}) };
      const result = await calls.make(
        { name: "handBack", input },
        { seat, asker },
        readOf(workspace),
      );
      return parseHandBack(result);
    };
    try {
      await workspace(noteMaybeSent(id, SITE));
      const first = await ask();
      assert.equal(held, true);
      assert.ok(first && typeof first === "object");
      await ask({ ...first, answer: "cancel" });
      assert.equal(held, true);
      const again = await ask();
      assert.ok(again && typeof again === "object");
      const release = Promise.withResolvers<void>();
      const writing = services.held.betweenNotes(() => release.promise);
      const answer = ask({ ...again, answer: "applied" });
      allowed = false;
      release.resolve();
      await writing;
      await assert.rejects(answer, Refused);
      assert.equal(held, true);
      assert.equal(line.waits(id), false);
      assert.equal(await workspace(statusOf(id)), "needs_you");
    } finally {
      await close();
    }
  }));

void test("a phone answer cannot undo Continue filling on the desktop while the turn waits", (t) =>
  withPhones(async (desk) => {
    const { id, give, ask, services, order, line, close } = await afterSend(desk, t.signal);
    try {
      await desk.workspace(noteMaybeSent(id, SITE));
      const phone = {
        ...phoneAsker(() => true, 42),
        holds: () => true,
        giving: { tab, connection: {}, release: () => assert.fail("The answer expired") },
      };
      const application = String(id);
      const other = await handedBack(services, application, order, phone);
      assert.ok(other && typeof other === "object");
      assert.equal(await give({ question: await ask(), answer: "fill" }), undefined);
      assert.equal(line.waits(id), true);
      const choice = { ...other, answer: "applied" } as const;
      assert.equal(await handedBack(services, { application, choice }, order, phone), "changed");
      assert.equal(await desk.workspace(statusOf(id)), "in_progress");
      assert.equal(line.waits(id), true);
      let held = true;
      const giving = {
        ...phone.giving,
        release: () => {
          held = false;
        },
      };
      const fresh = await handedBack(services, application, order, { ...phone, giving });
      assert.equal(fresh, undefined);
      assert.equal(held, false);
      assert.equal(line.waits(id), true);
    } finally {
      await close();
    }
  }));

void test("a tab bound while the first page is missing retires the earlier question", (t) =>
  withPhones(async (desk) => {
    const { id, ask, give, close } = await afterSend(desk, t.signal);
    try {
      await desk.workspace(noteMaybeSent(id, SITE));
      const question = await ask();
      tabOwners.bindPersons(tab, id);
      assert.equal(await give({ question, answer: "applied" }), "changed");
      assert.equal(await desk.workspace(statusOf(id)), "needs_you");
    } finally {
      tabOwners.forget(tab);
      await close();
    }
  }));
