// A search for jobs as a phone reads it, and its press on Look again (ARCHITECTURE §8): what the
// computer sends and keeps, a site with no yes, a second press, and a phone the person removed. Real
// SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listLooks, lookOf, setFilter } from "@applycalm/core/job-looks";
import { sayNo } from "@applycalm/core/job-standing";
import { seeList } from "@applycalm/core/look-again";
import { forgetSite } from "@applycalm/core/look-sites";
import { type LookAsked, PhoneLook, PhoneLooks } from "@applycalm/core/phone-link/find-jobs";
import { Schema } from "effect";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import { listedLook } from "../../src/main/find-view.ts";
import { phoneFind } from "../../src/main/phone-find.ts";
import { newJobsIn, phoneLooks } from "../../src/main/phone-looks.ts";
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
import { type Given, gives, judged, LIST, SITE } from "./find-flow-setup.ts";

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
  const now = { allowed: true };
  const failures: unknown[] = [];
  const phones = phoneFind({
    workspace,
    flow,
    agentOf: () => runAgent("", settings, undefined),
    started: () => Promise.resolve(),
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
  "a page whose site has no yes is passed, says so and is never opened",
  LIMIT,
  async () => {
    const { phones, asker, id, over, seen, workspace } = await withPhone(
      { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
      { behind: lists({ [SAFFRON]: [1] }), turns: [NOTHING] },
    );
    await workspace(forgetSite(new URL(ORCHARD).host));
    await phones.again(id, asker);
    const shown = await over();
    assert.deepEqual(seen.opened, [LIST, SAFFRON]);
    assert.deepEqual(
      shown.missed.map(({ site, why }) => [site, why]),
      [[new URL(ORCHARD).host, "needsYes"]],
    );
    assert.deepEqual(shown.round, { read: 2, remaining: 0, whole: true });
  },
);

void test("with no yes for any site nothing opens, and the phone hears why", LIMIT, async () => {
  const { phones, asker, id, over, seen, workspace } = await withPhone({ [LIST]: [1] });
  await workspace(forgetSite(SITE));
  assert.deepEqual(await phones.again(id, asker), ASKED);
  const shown = await over();
  assert.deepEqual([shown.refused, seen.opened], ["needsYes", []]);
  assert.deepEqual(
    shown.missed.map(({ why }) => why),
    ["needsYes"],
  );
  // The person looks again at the computer, which says for itself what comes of it.
  phones.pressed(id);
  assert.equal((await over()).refused, undefined);
});

void test("an address with a yes that leads to a site with none is passed too", LIMIT, async () => {
  const led = "https://elsewhere.example.com/jobs";
  const { phones, asker, id, over } = await withPhone(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: lists({ [ORCHARD]: [1] }),
      turns: [NOTHING],
      atSettled: (seen) => {
        if (seen.onShow === LIST) seen.onShow = led;
      },
    },
  );
  await phones.again(id, asker);
  const shown = await over();
  assert.deepEqual(
    shown.missed.map(({ why }) => why),
    ["needsYes"],
  );
});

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

void test("a search that is gone reads as none, and no look of it begins", LIMIT, async () => {
  const { flow, phones, asker, id, seen } = await withPhone({ [LIST]: [1] });
  await flow.remove(id);
  assert.equal(await phones.read(id, asker), null);
  assert.deepEqual(await phones.again(id, asker), { kind: "gone" });
  assert.deepEqual(seen.opened, []);
});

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
