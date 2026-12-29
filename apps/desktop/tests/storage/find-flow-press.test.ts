// What one press of a look has for itself, its agent and its three questions, and what a press for
// one search leaves of another (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lookOf } from "@applycalm/core/job-looks";
import { forgetSite } from "@applycalm/core/look-sites";
import { addEntry } from "@applycalm/core/profile";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { FindFlow } from "../../src/main/find-flow.ts";
import { pressedHere } from "../../src/main/phone-find.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { lists, ORCHARD, searched, turn } from "./find-again-setup.ts";
import {
  CODEX,
  ENTRY,
  flowOn,
  type Given,
  gives,
  HERE,
  judged,
  LIST,
  LISTED,
  pageOf,
  PROVIDER,
  SITE,
  started,
} from "./find-flow-setup.ts";
import { asks as asksFollowed, following, lists as listed, row } from "./find-followed-setup.ts";
import { ASK, searchedFor } from "./find-pages-setup.ts";

/** A turn that asks about its provider. */
const asks = () => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) });

/** The answer with a page's second job, which asks about its facts `labels`. */
const asking = (labels: readonly string[]) => {
  const { name, arguments: said } = gives(1);
  const facts = labels.map((label) => ({ label, kind: "must", quote: "Editor 2" }));
  const jobs = said.jobs.map((one) => ({ ...one, facts }));
  return { name, arguments: { ...said, jobs, questions: labels } };
};

void test("the lists of one look again ask three questions in all", async () => {
  const names = ["German", "French", "Dutch", "Danish"];
  const { flow, look, shows, again, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: lists({ [ORCHARD]: [2, 1] }),
      turns: [turn(asking(names.slice(0, 2))), turn(asking(names.slice(2))), turn(judged(2))],
    },
  );
  shows[LIST] = [2, 1];
  await flow.here(again);
  const { filters, found } = await look(search);
  assert.equal(found, 2);
  assert.deepEqual(
    filters.map(({ label }) => label),
    names.slice(0, 3),
  );
});

void test("employers whose jobs join a look again share the questions of its lists", async () => {
  const pay = { label: "Pay", kind: "plus", quote: "Pays EUR 60,000" };
  const german = { label: "German", kind: "must", quote: "You need German" };
  const { flow, look, employers, workspace, seen } = await following({
    turns: [
      turn(listed([row(1, "Garden Planner")])),
      turn(judged(1)),
      turn(gives(1)),
      turn(judged(1)),
      turn(asking(["French", "Dutch"])),
      turn(listed([row(2, "Map Editor", { facts: [pay, german] })], ["Pay", "German"])),
      turn(judged(3)),
    ],
    follows: true,
    page: {
      read: (had) => Promise.resolve(pageOf(seenTwice() ? [2, 1] : [1], { had })),
    },
  });
  const seenTwice = () => seen.turns >= 4;
  const search = started(await flow.here(asksFollowed(employers.slice(1))));
  await look(search);
  await flow.here({ ...HERE, search: String(search) });
  await look(search);
  await flow.here({ ...asksFollowed(employers, { search: String(search) }), again: true });
  await flow.settled();
  const { filters } = await workspace(lookOf(search));
  assert.deepEqual(
    filters.map(({ label }) => label),
    ["French", "Dutch", "Pay"],
  );
});

void test("a comparison of more jobs than one turn takes stays with the agent of its press", async () => {
  let settings: Settings = { language: "en", appearance: "system" };
  const picked: unknown[] = [];
  const by =
    (call: Parameters<typeof fakeHarness>[0][number]): NonNullable<Given["turns"]>[number] =>
    (_confirmed, setup) => {
      picked.push(setup.model ?? null);
      // The person picks another one in Settings while the first batch is compared.
      if (picked.length === 1) settings = { ...settings, codexModel: "another" };
      return fakeHarness([call]);
    };
  let first = 1;
  const { flow, look, workspace } = await flowOn({
    agent: () => settings,
    page: {
      read: (had) =>
        Promise.resolve(
          pageOf(
            Array.from({ length: first === 1 ? 40 : 1 }, (_none, at) => first + at),
            { had },
          ),
        ),
    },
    turns: [
      turn(gives(40)),
      turn(judged(40)),
      turn(gives(1)),
      turn(judged(1)),
      by(judged(40)),
      by(judged(1)),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  await look(search);
  first = 41;
  await flow.here({ ...HERE, search: String(search) });
  assert.equal((await look(search)).jobs.length, 41);
  await flow.addWish({ search: String(search), text: "Four days a week" });
  assert.ok((await look(search)).jobs.every(({ verdict }) => verdict !== null));
  assert.deepEqual(picked, [null, null]);
});

void test("a look whose end could not be told is done all the same", async () => {
  let fails = true;
  const { flow, look, workspace, seen } = await flowOn({
    turns: [turn(LISTED), turn(judged(2))],
    atTold: () => {
      if (!fails) return;
      fails = false;
      throw new Error("No banner");
    },
  });
  await workspace(addEntry(ENTRY));
  const { stage, problem, jobs } = await look(started(await flow.here(HERE)));
  assert.deepEqual([stage, problem], ["done", null]);
  assert.ok(jobs.every(({ verdict }) => verdict !== null));
  assert.deepEqual([seen.told, seen.failures.map(String)], [[], ["Error: No banner"]]);
});

void test("a yes to a question another search took the place of leaves that one's", async () => {
  const { flow, look } = await flowOn({ turns: [asks] });
  const first = started(await flow.search(ASK));
  await look(first);
  const second = started(await flow.search({ ...ASK, wishes: ["Oslo"] }));
  await look(second);
  assert.equal(started(await flow.confirm(String(first))), first);
  assert.notEqual(flow.asks(second), null);
  assert.equal((await look(second)).problem, "asks");
});

void test("a look again that can read none of its lists lets go of another search's question", async () => {
  let unread = false;
  // What a page that reads the other search at each change is told of its question.
  const heard: unknown[] = [];
  const page: { flow?: FindFlow; search: number } = { search: 0 };
  const { flow, look, seen, again } = await searched(
    { [LIST]: [1] },
    {
      turns: [asks],
      atChange: () => void heard.push(page.flow?.asks(page.search)),
      page: {
        read: (had) =>
          Promise.resolve(unread ? { refused: "signIn" as const } : pageOf([1], { had })),
      },
    },
  );
  const other = started(await flow.here({ ...HERE, agreed: { site: SITE, to: CODEX } }));
  await look(other);
  assert.deepEqual([flow.asks(other) === null, seen.follows], [false, 1]);
  Object.assign(page, { flow, search: other });
  unread = true;
  assert.equal((await flow.here(again)).kind, "looking");
  assert.equal((await look(other)).problem, null);
  assert.deepEqual([flow.asks(other), seen.follows], [null, 0]);
  // A page that read the search before the question went draws it without its card now.
  assert.equal(heard.at(-1), null);
});

const refusesYes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse BEFORE INSERT ON list_sites
               BEGIN SELECT RAISE(ABORT, 'Cannot save'); END`;
});

void test("a page whose yes could not be saved is let go of", async () => {
  const { flow, seen, ask, workspace } = await searchedFor();
  assert.equal((await flow.here(ask)).kind, "ask");
  assert.equal(seen.held, 1);
  await workspace(refusesYes);
  await assert.rejects(flow.here({ ...ask, agreed: { site: SITE, to: CODEX } }));
  assert.equal(seen.held, 0);
});

/** The presses at the computer, beside which no phone is at work. */
const atComputer = (flow: FindFlow) =>
  pressedHere(flow, { pressed: () => undefined, stop: (search) => flow.stop(search) });

void test("a phone's press passes over a page whose card waits at the computer, which stays", async () => {
  const { flow, look, seen, again, search, workspace } = await searched(
    { [LIST]: [1] },
    { turns: [turn(gives(1))] },
  );
  const own = atComputer(flow);
  await workspace(forgetSite(SITE));
  assert.equal((await own.here(again)).kind, "ask");
  // What a phone sends names each page whose site has no yes, to which nobody said no.
  await flow.here({ ...again, skip: ["1"] });
  assert.equal(seen.held, 1);
  const yes = { ...again, page: "1", agreed: { site: SITE, to: CODEX } };
  assert.equal((await own.here(yes)).kind, "looking");
  await look(search);
  assert.equal(seen.held, 0);
});

void test("a page whose card is passed over, or whose search goes, is let go of", async () => {
  const { flow, seen, again, search, workspace } = await searched({ [LIST]: [1] });
  const own = atComputer(flow);
  await workspace(forgetSite(SITE));
  assert.equal((await flow.here(again)).kind, "ask");
  assert.equal(seen.held, 1);
  await own.here({ ...again, skip: ["1"] });
  assert.equal(seen.held, 0);
  assert.equal((await flow.here(again)).kind, "ask");
  assert.equal(seen.held, 1);
  await flow.remove(String(search));
  assert.equal(seen.held, 0);
});

/** Why the search did not read a page can be saved no more. */
const refusesTrouble = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse BEFORE UPDATE ON look_pages
               BEGIN SELECT RAISE(ABORT, 'Cannot save'); END`;
});

void test("a page whose card is passed over is let go of though the rest of the press fails", async () => {
  const { flow, seen, again, workspace } = await searched({ [LIST]: [1], [ORCHARD]: [1] });
  const own = atComputer(flow);
  await workspace(forgetSite(SITE));
  assert.equal((await own.here(again)).kind, "ask");
  assert.equal(seen.held, 1);
  await workspace(refusesTrouble);
  await assert.rejects(own.here({ ...again, skip: ["1"] }));
  assert.equal(seen.held, 0);
});
