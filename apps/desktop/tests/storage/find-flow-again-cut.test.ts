// A look again that was cut short or could not read a page, and what the next one makes of it
// (ARCHITECTURE §6.6). Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { seeList } from "@applycalm/core/look-again";
import { agreeToSite, forgetSite } from "@applycalm/core/look-sites";
import { lists, NOTHING, ORCHARD, SAFFRON, searched, turn } from "./find-again-setup.ts";
import { gives, judged, LIST, pageOf, SITE, started } from "./find-flow-setup.ts";

void test("the person's use of a list that still opens ends the look, and keeps its tab", async () => {
  const { flow, look, again, shows, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    { behind: { [ORCHARD]: { left: "taken" } }, turns: [turn(gives(1)), turn(judged(1))] },
  );
  shows[LIST] = [2, 1];
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.stage, found.found, found.goesOn], ["done", 1, "taken"]);
  // The third list did not open, and nothing closed what the person uses.
  assert.deepEqual([seen.opened, seen.closed], [[LIST, ORCHARD], []]);
  assert.deepEqual(
    found.pages.map(({ inLook }) => inLook),
    [true, false, false],
  );
});

void test("a Stop closes the tabs the look opened and nobody used", async () => {
  let stop: (() => void) | undefined;
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1], [SAFFRON]: [1] },
    {
      behind: lists({ [ORCHARD]: [1] }),
      turns: [
        NOTHING,
        () => {
          stop?.();
          return NOTHING();
        },
      ],
    },
  );
  stop = () => void seen.stop?.();
  await flow.here(again);
  assert.equal((await look(search)).stage, "stopped");
  assert.deepEqual(
    [seen.opened, seen.closed.toSorted()],
    [
      [LIST, ORCHARD],
      [LIST, ORCHARD],
    ],
  );
});

void test("a Stop while the first page is read closes its tab, and no turn begins", async () => {
  const { flow, again, other, seen } = await searched({ [LIST]: [1], [ORCHARD]: [1] });
  other.read = (had) => {
    void seen.stop?.();
    return pageOf([1], { had });
  };
  const { turns } = seen;
  assert.deepEqual(await flow.here(again), { kind: "refused", why: "cancelled" });
  await flow.settled();
  assert.deepEqual([seen.opened, seen.closed, seen.turns], [[LIST], [LIST], turns]);
});

const up = (last: number, first = 1) =>
  Array.from({ length: last - first + 1 }, (_none, at) => first + at).toReversed();

void test("a look that took its forty goes on at the next press where it stopped", async () => {
  // Sixty new jobs over the two from before, twenty on each part.
  const parts = [up(62, 43), up(42, 23), up(22, 3), [2, 1]];
  let part = 0;
  const { flow, look, again, shows, search } = await searched(
    { [LIST]: [1, 2] },
    {
      turns: [
        turn(gives(20)),
        turn(gives(20)),
        turn(judged(40)),
        NOTHING,
        NOTHING,
        turn(gives(20)),
        NOTHING,
        turn(judged(20)),
      ],
      shows: ({ had }) => {
        part += 1;
        return pageOf(parts[part] ?? [], { address: `${LIST}&page=${String(part + 1)}`, had });
      },
      after: "more",
    },
  );
  shows[LIST] = parts[0] ?? [];
  await flow.here(again);
  const first = await look(search);
  assert.deepEqual([first.found, first.goesOn, first.jobs.length], [40, "more", 42]);
  part = 0;
  await flow.here(again);
  const second = await look(search);
  assert.deepEqual([second.found, second.goesOn, second.jobs.length], [20, "seen", 62]);
});

void test("a look the person stopped goes on at the next press past what it had found", async () => {
  let stops = true;
  const { flow, look, again, shows, search } = await searched(
    { [LIST]: [1] },
    {
      turns: [turn(gives(2)), NOTHING, turn(gives(1)), turn(judged(3))],
      shows: ({ had }, _times, { stop }) => {
        if (stops) void stop?.();
        stops = false;
        return pageOf([2, 1], { address: `${LIST}&page=2`, had });
      },
    },
  );
  shows[LIST] = [4, 3];
  await flow.here(again);
  assert.deepEqual((await look(search)).stage, "stopped");
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn, found.jobs.length], [1, "seen", 4]);
});

/** A job of another kind of address from its third on. */
const odd = (job: number) => `https://${SITE}/${job > 2 ? "view/a/b/" : "job/"}${String(job)}`;

void test("a new job of another shape under a known one on top is read on from", async () => {
  const { flow, look, again, other, seen, search } = await searched(
    { [LIST]: [1] },
    { turns: [turn(gives(1, 2)), turn(judged(1))], shows: () => ({ ends: "end" }) },
  );
  // The site put the known job on top.
  other.read = (had) => pageOf([1, 3], { had, at: odd });
  await flow.here(again);
  const found = await look(search);
  assert.deepEqual([found.found, found.goesOn, seen.shown], [1, "end", 1]);
});

void test("each list opens in the browser profile it was read in, and keeps it", async () => {
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { profiles: { [LIST]: "work", [ORCHARD]: "home" }, turns: [NOTHING, NOTHING] },
  );
  await flow.here(again);
  const { pages } = await look(search);
  assert.deepEqual(seen.profiles, ["work", "home"]);
  assert.deepEqual(
    pages.map(({ profile }) => profile),
    ["work", "home"],
  );
});

void test("a page that could not be read is read alone in the same look, and joins its count", async () => {
  const { flow, look, workspace, again, shows, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { turns: [turn(gives(1)), turn(judged(1)), turn(gives(1)), turn(judged(1))] },
  );
  shows[LIST] = [2, 1];
  shows[ORCHARD] = [2, 1];
  await workspace(forgetSite(new URL(ORCHARD).host));
  await flow.here(again);
  assert.equal((await look(search)).pages[1]?.trouble, "needsYes");
  await workspace(agreeToSite(new URL(ORCHARD).host));
  await workspace(seeList(search, (await look(search)).endedAt ?? ""));
  await flow.here({ ...again, again: false, page: "2" });
  const found = await look(search);
  assert.deepEqual([found.found, found.againOf, found.goesOn], [2, 2, "seen"]);
  assert.equal(found.jobs.filter(({ fresh }) => fresh).length, 4);
});

void test("a page whose site leads to another one opens where the person's yes is, and only with it", async () => {
  const MOVED = "https://careers.example.org/orchard";
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    {
      behind: { ...lists({ [MOVED]: [1] }), [ORCHARD]: lists({ [MOVED]: [1] })[MOVED] ?? {} },
      turns: [NOTHING, NOTHING, NOTHING, NOTHING, NOTHING],
    },
  );
  await workspace(agreeToSite(new URL(MOVED).host));
  await flow.here(again);
  assert.equal((await look(search)).pages[1]?.ledTo, MOVED);
  seen.opened.length = 0;
  await flow.here(again);
  await look(search);
  assert.deepEqual(seen.opened, [LIST, MOVED]);
  await workspace(forgetSite(new URL(MOVED).host));
  seen.opened.length = 0;
  await flow.here(again);
  assert.equal((await look(search)).pages[1]?.trouble, "needsYes");
  assert.deepEqual(seen.opened, [LIST]);
});

void test("the first page of a look again opens where the person's yes is as well", async () => {
  const MOVED = "https://careers.example.org/maps";
  const { flow, look, workspace, again, seen, search } = await searched(
    { [LIST]: [1] },
    {
      turns: [NOTHING, NOTHING],
      atSettled: (now) => {
        if (now.onShow === LIST) now.onShow = MOVED;
      },
    },
  );
  await workspace(agreeToSite(new URL(MOVED).host));
  await flow.here(again);
  assert.equal((await look(search)).pages[0]?.ledTo, MOVED);
  // The site it left may have no yes any more, and hears of no visit.
  await workspace(forgetSite(SITE));
  seen.opened.length = 0;
  await flow.here(again);
  await look(search);
  assert.deepEqual(seen.opened, [MOVED]);
});

void test("a look that can read none of its pages ends, and says it of each", async () => {
  const { flow, look, again, seen, search } = await searched(
    { [LIST]: [1], [ORCHARD]: [1] },
    { opens: "notOpened" },
  );
  const { turns } = seen;
  assert.equal(started(await flow.here(again)), search);
  const found = await look(search);
  assert.deepEqual([found.stage, found.problem, found.againOf], ["done", null, 2]);
  assert.deepEqual(
    found.pages.map(({ trouble, inLook }) => [trouble, inLook]),
    [
      ["notOpened", true],
      ["notOpened", true],
    ],
  );
  assert.equal(seen.turns, turns);
});
