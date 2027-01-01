// The list of every application a phone may ask for: what a row holds, and how a long list comes in
// parts. A real workspace, and calls over a real socket. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, type NewApplication } from "@applycalm/core/applications";
import { LISTED_AT_ONCE, PhoneApplications } from "@applycalm/core/phone-link/applications";
import { forkApplication } from "@applycalm/core/forks";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { listListedApplications } from "../../src/main/applications-view.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { approvedFill, ORCHARD as ORCHARD_LINK } from "./approved-fill.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

const read = Schema.decodeUnknownSync(PhoneApplications, { onExcessProperty: "error" });
const ORCHARD: NewApplication = {
  company: "Orchard Lane",
  roleTitle: "Shop manager",
  location: "Leeds",
  sourceUrl: "https://orchard-lane.example/jobs/1",
  status: "applied",
};

/** How many of a long list changed before the others, and how many after them. */
const EDGE = 10;

const addMany = (many: number) =>
  Effect.forEach(Array.from({ length: many }), () => addApplication(ORCHARD));

/** Serves the list as applications-ipc.ts does for the page. */
function servesList({ calls, workspace }: Desk): void {
  const handler = checkedHandler(Schema.Undefined, () => workspace(listListedApplications));
  calls.serve(CHANNELS.listApplications, (raw, asker) => handler(true, raw, asker));
}

/** Asks for the list, each time after what `after` says, and answers with what comes back. */
function asksOn(phone: ScriptedPhone) {
  let id = 0;
  return async (input: Schema.Json) => {
    id += 1;
    await phone.send({ type: "call", id, name: "listApplications", input });
    for (;;) {
      const heard = await phone.next();
      assert.notEqual(heard.type, "closed");
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
}
type Answer = Awaited<ReturnType<ReturnType<typeof asksOn>>>;
const listOf = (answer: Answer) => read(answer.done ? answer.value : assert.fail("It is refused"));

void test("a row of the phone's list holds the job, its status and its last change alone", () =>
  withPhones(async (desk) => {
    servesList(desk);
    const { workspace } = desk;
    const add = (application: Partial<NewApplication>) =>
      workspace(addApplication({ ...ORCHARD, ...application }));
    const applied = await add({});
    const closed = await add({ status: "needs_you", company: null });
    await workspace(keepPostingAnswer(closed, "closed"));
    await workspace(keepPostingAnswer(closed, "closed"));
    const { phone } = await paired(desk, "Rana’s phone");
    const { applications, ...rest } = listOf(await asksOn(phone)({ after: null }));
    assert.deepEqual(rest, { total: 2, more: false });
    const days = new Map(
      (await workspace(listListedApplications)).map((one) => [one.id, one.changedAt]),
    );
    const at = (id: number) => days.get(String(id)) ?? assert.fail("It is listed");
    const role = "Shop manager";
    assert.deepEqual(
      applications.toSorted((one, other) => Number(one.application) - Number(other.application)),
      [
        {
          application: String(applied),
          company: "Orchard Lane",
          role,
          status: "applied",
          changedAt: at(applied),
        },
        {
          application: String(closed),
          company: null,
          role,
          status: "needsYou",
          changedAt: at(closed),
          closed: true,
        },
      ],
    );
  }));

void test("a copy has the name the computer tells it apart by", () =>
  withPhones(async (desk) => {
    servesList(desk);
    const { workspace, data } = desk;
    const { phone } = await paired(desk, "Rana’s phone");
    const first = await approvedFill(workspace, data, [ORCHARD_LINK]);
    const made = await workspace(forkApplication(data, first));
    const { applications } = listOf(await asksOn(phone)({ after: null }));
    assert.deepEqual(
      new Map(applications.map(({ application, role }) => [application, role])),
      new Map([
        [String(first), "Support Engineer"],
        [String(made), "Support Engineer (2)"],
      ]),
    );
  }));

void test("a long list comes in parts that hold each application once, in the page's order", () =>
  withPhones(async (desk) => {
    servesList(desk);
    const { workspace } = desk;
    const count = 2 * LISTED_AT_ONCE + 1;
    // Both parts end among those that changed at one moment, so the time alone does not say where.
    const later = Effect.andThen(TestClock.adjust("1 minute"), addMany(EDGE));
    const seeds = Effect.all([
      addMany(EDGE),
      TestClock.adjust("1 minute"),
      addMany(count - 2 * EDGE),
      later,
    ]);
    await workspace(Effect.provide(seeds, TestClock.layer()));
    const { phone } = await paired(desk, "Rana’s phone");
    const ask = asksOn(phone);
    const got: string[] = [];
    const times: string[] = [];
    const sizes: number[] = [];
    let after: Schema.Json = null;
    for (let more = true; more;) {
      const part = listOf(await ask({ after }));
      assert.equal(part.total, count);
      got.push(...part.applications.map(({ application }) => application));
      times.push(...part.applications.map(({ changedAt }) => changedAt));
      sizes.push(part.applications.length);
      const last = part.applications.at(-1) ?? assert.fail("A part that comes holds one");
      after = { application: last.application, changedAt: last.changedAt };
      ({ more } = part);
    }
    assert.deepEqual(sizes, [LISTED_AT_ONCE, LISTED_AT_ONCE, 1]);
    for (const end of [LISTED_AT_ONCE, 2 * LISTED_AT_ONCE])
      assert.equal(times[end - 1], times[end]);
    assert.deepEqual(
      got,
      (await workspace(listListedApplications)).map(({ id }) => id),
    );
  }));

void test("a list asked for in any other way is refused", () =>
  withPhones(async (desk) => {
    servesList(desk);
    const { phone } = await paired(desk, "Rana’s phone");
    const ask = asksOn(phone);
    for (const input of [
      null,
      {},
      { after: "1" },
      { after: { application: "../1", changedAt: "" } },
    ])
      assert.equal((await ask(input)).done, false, JSON.stringify(input));
    assert.deepEqual(listOf(await ask({ after: null })), {
      applications: [],
      total: 0,
      more: false,
    });
  }));
