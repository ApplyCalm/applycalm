// A search for jobs as a phone reads it, and its press on Look again (ARCHITECTURE §8): what the
// computer sends and keeps, a site with no yes, a second press, and a phone the person removed. Real
// SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { endLook, listLooks, lookOf, setFilter } from "@applycalm/core/job-looks";
import { sayNo } from "@applycalm/core/job-standing";
import { seeList } from "@applycalm/core/look-again";
import { asksSignIn, keepPages } from "@applycalm/core/look-pages";
import { agreeToSite, forgetSite } from "@applycalm/core/look-sites";
import {
  JOBS_ON_PHONE,
  type LookAsked,
  PhoneLook,
  PhoneLooks,
} from "@applycalm/core/phone-link/find-jobs";
import { Schema } from "effect";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import { listedLook } from "../../src/main/find-view.ts";
import { phoneFind, pressedHere } from "../../src/main/phone-find.ts";
import { newJobsIn, phoneLook, phoneLooks } from "../../src/main/phone-looks.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Settings } from "../../src/shared/settings.ts";
import {
  lists,
  NOTHING,
  ORCHARD,
  SAFFRON,
  searched,
  type Shows,
  turn,
} from "./find-again-setup.ts";
import { type Given, gives, judged, LIST, SITE, started } from "./find-flow-setup.ts";
import {
  asks,
  following,
  KESTREL_AT,
  lists as listing,
  row as rowOf,
} from "./find-followed-setup.ts";

const strict = { onExcessProperty: "error" } as const;
const readLook = Schema.decodeUnknownSync(PhoneLook, strict);
const readLooks = Schema.decodeUnknownSync(PhoneLooks, strict);
const SETTINGS: Settings = { language: "en", appearance: "system" };
const LIMIT = { timeout: 20_000 };
const ASKED: LookAsked = { kind: "looking" };

/** A search whose lists were read once, with a phone that is allowed until a test says no more. */
async function withPhone(first: Shows, given: Given = {}, settings = SETTINGS) {
  const made = await searched(first, given);
  const { flow, workspace, seen, look, search } = made;
  const now = { allowed: true, busy: false, held: Promise.resolve(), started: Promise.resolve() };
  const failures: unknown[] = [];
  const phones = phoneFind({
    workspace: async (effect) => {
      if (now.busy) throw new Error("The workspace is busy");
      await now.held;
      return workspace(effect);
    },
    flow,
    agentOf: () => runAgent("", settings, undefined),
    started: () => now.started,
    changed: () => undefined,
    failed: (error) => failures.push(error),
  });
  const asker = phoneAsker(() => now.allowed, 3);
  const id = String(search);
  /** The search as the phone draws it, which its own schema has to take whole. */
  const read = async () => readLook(await phones.read(id, asker)) ?? assert.fail("It is there");
  /** The search once no press and no look is at work on it. */
  const over = async () => {
    // The store answers at once, so the look gets its turn only between two reads.
    while ((await read()).opening === true) await new Promise((resolve) => setImmediate(resolve));
    await look(search);
    return read();
  };
  return { ...made, phones, asker, id, now, failures, read, over, seen };
}

void test(
  "a search holds its groups, lines and addresses, and no word of a posting",
  LIMIT,
  async () => {
    const { workspace, read, search } = await withPhone({ [LIST]: [1, 2, 3] });
    const { jobs } = await workspace(lookOf(search));
    await workspace(sayNo(search, jobs[1]?.id ?? 0, true));
    await workspace(setFilter(search, { label: "German", keep: "only" }));
    const shown = await read();
    assert.deepEqual(shown.counts, { good: 0, look: 0, open: 0, out: 3 });
    assert.deepEqual(
      shown.jobs.map(({ group, why, no }) => [group, why, no]),
      [
        ["out", { kind: "silent", what: "German" }, false],
        ["out", { kind: "saidNo", what: "" }, true],
        ["out", { kind: "silent", what: "German" }, false],
      ],
    );
    assert.deepEqual(shown.jobs[0]?.sites, [{ site: SITE, address: `https://${SITE}/job/1` }]);
    assert.deepEqual(shown.filters.at(-1), { label: "German", keep: "only" });
    assert.deepEqual(shown.agent, { provider: "codex", model: null });
    assert.deepEqual([shown.again, shown.missed, shown.round], [true, [], undefined]);
    for (const kept of ["words", "quote", "facts", "profile"])
      assert.ok(!JSON.stringify(shown).includes(`"${kept}"`), kept);
  },
);

void test("a list of followed employers comes whole, with no page to look at", LIMIT, async () => {
  const on = await following({
    turns: [turn(listing([rowOf(1, "Map Tester")])), turn(judged(2))],
  });
  const search = started(await on.flow.here(asks(on.employers.slice(0, 1))));
  const found = await on.look(search);
  const listed = readLooks(phoneLooks((await on.workspace(listLooks)).map(listedLook)));
  assert.deepEqual(
    listed.looks.map(({ site, jobs, fresh, pages }) => [site, jobs, fresh, pages]),
    [[null, 2, 2, 0]],
  );
  const now = { opening: false, refused: undefined, agent: null };
  const shown = readLook(phoneLook(found, now)) ?? assert.fail("It is there");
  assert.deepEqual([shown.site, shown.again, shown.missed], [null, false, []]);
  assert.deepEqual(
    shown.jobs.map(({ sites }) => sites),
    ["k-2", "k-1"].map((job) => [{ site: "jobs.lever.co", address: `${KESTREL_AT}/${job}` }]),
  );
});

void test("no list is read in the middle of a yes that starts its jobs", LIMIT, async () => {
  const { read, now, workspace, search } = await withPhone({ [LIST]: [1] });
  const starts = Promise.withResolvers<void>();
  now.started = starts.promise;
  const reads = read();
  await workspace(setFilter(search, { label: "German", keep: "only" }));
  starts.resolve();
  assert.deepEqual((await reads).filters.at(-1), { label: "German", keep: "only" });
});

void test("the agent named is the one its applications start with now", LIMIT, async () => {
  const settings = { ...SETTINGS, piModel: "anthropic/claude" };
  const { read } = await withPhone({ [LIST]: [1] }, {}, settings);
  assert.deepEqual((await read()).agent, { provider: "pi", model: "anthropic/claude" });
});

void test(
  "a press answers at once, and the search says how it goes on and ended",
  LIMIT,
  async () => {
    const opening = Promise.withResolvers<void>();
    const { phones, asker, id, shows, read, over, seen } = await withPhone(
      { [LIST]: [1, 2] },
      { opening: opening.promise, turns: [turn(gives(1)), turn(judged(1))] },
    );
    shows[LIST] = [3, 1, 2];
    assert.deepEqual(await phones.again(id, asker), ASKED);
    assert.equal((await read()).opening, true);
    // A second press finds the first one, also while its page opens.
    assert.deepEqual(await phones.again(id, asker), { kind: "busy", search: id });
    opening.resolve();
    const shown = await over();
    assert.deepEqual(shown.round, { read: 1, remaining: 0, whole: true });
    assert.deepEqual([shown.now, shown.found, shown.refused], ["found", 1, undefined]);
    assert.deepEqual(seen.opened, [LIST]);
  },
);

void test(
  "a page whose site has no yes is passed and says so, unless no yes would help it",
  LIMIT,
  async (t) => {
    t.after(() => keepOffSites([]));
    const { phones, asker, id, over, seen, workspace } = await withPhone(
      { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
      { turns: [NOTHING] },
    );
    for (const site of [ORCHARD, SAFFRON]) await workspace(forgetSite(new URL(site).host));
    keepOffSites([new URL(SAFFRON).host]);
    await phones.again(id, asker);
    const shown = await over();
    const whys = shown.missed.map(({ why }) => why);
    assert.deepEqual([seen.opened, whys], [[LIST], ["needsYes", "keptOff"]]);
    assert.deepEqual(shown.round, { read: 1, remaining: 0, whole: true });
  },
);

void test("with no yes for any site nothing opens, and the phone hears why", LIMIT, async () => {
  const { flow, phones, asker, id, over, seen, workspace } = await withPhone({ [LIST]: [1] });
  await workspace(forgetSite(SITE));
  assert.deepEqual(await phones.again(id, asker), ASKED);
  const shown = await over();
  assert.deepEqual([shown.refused, seen.opened], ["needsYes", []]);
  assert.deepEqual(
    shown.missed.map(({ why }) => why),
    ["needsYes"],
  );
  // Whatever they press at the computer says for itself what comes of it.
  await pressedHere(flow, phones).judge(id);
  assert.equal((await over()).refused, undefined);
});

void test("a press the store fails on leaves the way to the next one", LIMIT, async () => {
  const { phones, asker, id, now, over } = await withPhone({ [LIST]: [1] }, { turns: [NOTHING] });
  now.busy = true;
  await assert.rejects(phones.again(id, asker), /busy/);
  now.busy = false;
  assert.deepEqual(await phones.again(id, asker), ASKED);
  assert.deepEqual((await over()).round, { read: 1, remaining: 0, whole: true });
});

void test("a Stop before any page opens keeps every page shut", LIMIT, async () => {
  const { flow, phones, asker, id, over, seen } = await withPhone(
    { [LIST]: [1] },
    { turns: [NOTHING] },
  );
  await phones.again(id, asker);
  await pressedHere(flow, phones).stop(id);
  const shown = await over();
  assert.deepEqual([seen.opened, shown.refused], [[], undefined]);
});

void test("a press the computer was before leaves the computer's look alone", LIMIT, async () => {
  const opening = Promise.withResolvers<void>();
  const { flow, phones, again, id, asker, now, look, search, read } = await withPhone(
    { [LIST]: [1, 2] },
    { opening: opening.promise, turns: [NOTHING] },
  );
  const asked = phones.again(id, asker);
  const own = flow.here(again);
  await asked;
  while ((await read()).opening === true) await new Promise((next) => setImmediate(next));
  // What it met is this very search at work, which says for itself how it goes.
  assert.equal((await read()).refused, undefined);
  now.allowed = false;
  phones.phonesChanged();
  opening.resolve();
  assert.equal((await own).kind, "looking");
  assert.equal((await look(search)).stage, "done");
});

void test("an address with a yes that leads to a site with none is passed too", LIMIT, async () => {
  const led = "https://elsewhere.example.com/jobs";
  const { phones, asker, id, over, seen } = await withPhone(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: lists({ [ORCHARD]: [1] }),
      turns: [NOTHING, NOTHING],
      atSettled: (now) => {
        if (now.onShow === LIST) now.onShow = led;
      },
    },
  );
  await phones.again(id, asker);
  const names = [[new URL(led).host, "needsYes"]];
  const missed = async () => (await over()).missed.map(({ site, why }) => [site, why]);
  assert.deepEqual(await missed(), names);
  // The next press knows where it leads, and calls neither site.
  seen.opened.length = 0;
  await phones.again(id, asker);
  assert.deepEqual(await missed(), names);
  assert.deepEqual(seen.opened, [ORCHARD]);
});

void test("a later page that leads to a site with no yes names that site too", LIMIT, async () => {
  const led = "https://elsewhere.example.com/jobs";
  const { phones, asker, id, over, seen } = await withPhone(
    { [LIST]: [1], [ORCHARD]: [1] },
    { behind: { [ORCHARD]: lists({ [led]: [1] })[led] ?? {} }, turns: [NOTHING, NOTHING] },
  );
  await phones.again(id, asker);
  const sites = async () => (await over()).missed.map(({ site }) => site);
  assert.deepEqual(await sites(), [new URL(led).host]);
  seen.opened.length = 0;
  await phones.again(id, asker);
  assert.deepEqual(await sites(), [new URL(led).host]);
  assert.deepEqual(seen.opened, [LIST]);
});

void test(
  "a listed page that asked for a password at its first reading says so",
  LIMIT,
  async () => {
    const { phones, asker, id, over, read, search, workspace } = await withPhone(
      { [LIST]: [1] },
      { turns: [NOTHING] },
    );
    await workspace(keepPages(search, [{ address: ORCHARD, title: "Orchard", why: "" }]));
    assert.deepEqual((await read()).missed, []);
    const { pages } = await workspace(lookOf(search));
    await workspace(asksSignIn(search, pages.find(({ address }) => address === ORCHARD)?.id ?? 0));
    const waits = [[new URL(ORCHARD).host, "signIn"]];
    const missed = ({ missed: of }: Awaited<ReturnType<typeof read>>) =>
      of.map(({ site, why }) => [site, why]);
    assert.deepEqual(missed(await read()), waits);
    // A look again at the pages read before leaves it waiting.
    await phones.again(id, asker);
    assert.deepEqual(missed(await over()), waits);
  },
);

void test(
  "a phone the person removed starts no look, and ends the one it began",
  LIMIT,
  async () => {
    const opening = Promise.withResolvers<void>();
    const { phones, asker, id, now, seen, look, search, failures } = await withPhone(
      { [LIST]: [1, 2] },
      { opening: opening.promise, turns: [NOTHING] },
    );
    const { turns } = seen;
    await phones.again(id, asker);
    now.allowed = false;
    phones.phonesChanged();
    await look(search);
    assert.equal(seen.turns, turns);
    await assert.rejects(phones.again(id, asker), Refused);
    await assert.rejects(phones.read(id, asker), Refused);
    assert.deepEqual(failures, []);
  },
);

void test("a look that began at the computer goes on when a phone is removed", LIMIT, async () => {
  const { flow, phones, again, id, asker, now, look, search, over } = await withPhone(
    { [LIST]: [1, 2] },
    { turns: [NOTHING] },
  );
  await phones.again(id, asker);
  await over();
  // The press of the phone is over by now, and the next look is the person's.
  assert.equal((await flow.here(again)).kind, "looking");
  now.allowed = false;
  phones.phonesChanged();
  const ended = await look(search);
  assert.deepEqual([ended.stage, ended.problem], ["done", "nothingNew"]);
});

void test("a removed phone's press that opened nothing stops no look", LIMIT, async () => {
  const { flow, phones, again, id, asker, now, look, search } = await withPhone(
    { [LIST]: [1, 2] },
    { turns: [NOTHING] },
  );
  const hold = Promise.withResolvers<void>();
  now.held = hold.promise;
  const asked = phones.again(id, asker);
  const own = flow.here(again);
  now.allowed = false;
  phones.phonesChanged();
  assert.deepEqual([(await own).kind, (await look(search)).stage], ["looking", "done"]);
  hold.resolve();
  await asked;
});

void test("a search that is gone reads as none, and no look of it begins", LIMIT, async () => {
  const { flow, phones, asker, id, seen } = await withPhone({ [LIST]: [1] });
  await flow.remove(id);
  assert.equal(await phones.read(id, asker), null);
  assert.deepEqual(await phones.again(id, asker), { kind: "gone" });
  assert.deepEqual(seen.opened, []);
});

void test(
  "a page passed for the site it led to names that site, and is let go of",
  LIMIT,
  async () => {
    const led = "https://elsewhere.example.com/jobs";
    const { phones, asker, id, over, seen, workspace } = await withPhone(
      { [LIST]: [1] },
      {
        turns: [NOTHING],
        atSettled: (now) => {
          now.onShow = led;
        },
      },
    );
    await phones.again(id, asker);
    await over();
    assert.equal(seen.held, 0);
    // With the yes for where it leads, the list is read there. Then that yes is taken back.
    await workspace(agreeToSite(new URL(led).host));
    await phones.again(id, asker);
    await over();
    await workspace(forgetSite(new URL(led).host));
    await phones.again(id, asker);
    assert.deepEqual(
      (await over()).missed.map(({ site }) => site),
      [new URL(led).host],
    );
  },
);

void test("work the person added since is there for the phone as for the page", LIMIT, async () => {
  const { read, search, workspace } = await withPhone({ [LIST]: [1] });
  await workspace(endLook(search, { stage: "failed", problem: "noProfile" }));
  const shown = await read();
  assert.deepEqual([shown.problem, shown.now], [null, "found"]);
});

void test(
  "a new job is never cut before an old one, and each stands in its group",
  LIMIT,
  async () => {
    const { search, workspace } = await withPhone({ [LIST]: [1] });
    const look = await workspace(lookOf(search));
    const [job = assert.fail("It has one")] = look.jobs;
    const many = JOBS_ON_PHONE + 5;
    const jobs = Array.from({ length: many }, (_none, at) => ({
      ...job,
      id: at + 1,
      fresh: at >= many - 2,
      no: at === many - 1,
    }));
    const how = { opening: false, refused: undefined, agent: null };
    const shown = readLook(phoneLook({ ...look, jobs }, how)) ?? assert.fail("It is there");
    assert.equal(shown.jobs.length, JOBS_ON_PHONE);
    assert.deepEqual(
      [shown.jobs[0]?.id, shown.jobs.at(-1)?.id, shown.jobs.at(-1)?.group],
      [String(many - 1), String(many), "out"],
    );
    assert.deepEqual(shown.counts, { good: 0, look: many - 1, open: 0, out: 1 });
  },
);

void test(
  "the list of searches says how many new jobs wait until the person saw them",
  LIMIT,
  async () => {
    const { workspace, search } = await withPhone({ [LIST]: [1, 2] });
    const looks = async () => (await workspace(listLooks)).map(listedLook);
    const [row] = readLooks(phoneLooks(await looks())).looks;
    assert.deepEqual([row?.jobs, row?.fresh, row?.site], [2, 2, SITE]);
    const [fresh] = newJobsIn(await looks());
    assert.deepEqual([fresh?.search, fresh?.count], [String(search), 2]);
    assert.deepEqual(newJobsIn((await looks()).map((one) => ({ ...one, now: "reading" }))), []);
    const { endedAt } = await workspace(lookOf(search));
    await workspace(seeList(search, endedAt ?? assert.fail("The look ended")));
    assert.deepEqual(newJobsIn(await looks()), []);
  },
);
