// The agents outside ApplyCalm on a real port, data folder and workspace (ARCHITECTURE §3.7): when
// they are let in, and what the person's answer to their card does.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { connect as connectTo, createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { listApplications } from "@applycalm/core/applications";
import { suggestedOutside } from "@applycalm/core/message-reads";
import { runsOf } from "@applycalm/core/runs";
import { deleteApplication } from "@applycalm/core/delete";
import { connect } from "../../../../packages/harness-bridge/src/mcp-client.ts";
import { OUTSIDE_FILE } from "../../src/main/outside-file.ts";
import { OUTSIDE_AN_HOUR } from "../../src/shared/outside-agents.ts";
import { refusalOf } from "../outside-agent.ts";
import { agentOf, GRID, inOutside, LIMIT, LINK, onView } from "./outside-setup.ts";

const portIn = (address: string) => Number(new URL(address).port);

/** Whether anything takes a connection on `port` of this computer. */
async function listens(port: number): Promise<boolean> {
  const socket = connectTo(port, "127.0.0.1");
  const came = Promise.withResolvers<boolean>();
  socket.once("connect", () => came.resolve(true)).once("error", () => came.resolve(false));
  try {
    return await came.promise;
  } finally {
    socket.destroy();
  }
}

void test("it is off until the person turns it on, and Off stops it", LIMIT, () =>
  inOutside(async (outside) => {
    const { agents, data, settings } = outside;
    await agents.start();
    assert.deepEqual(agents.view(), { state: "off" });
    assert.throws(() => readFileSync(join(data, OUTSIDE_FILE)), /ENOENT/, "nothing is made before");
    await agents.turn(true);
    const { address, key } = onView(outside);
    assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    assert.deepEqual(settings.current().outsideAgents, { on: true, port: portIn(address) });
    assert.ok(await listens(portIn(address)));
    await agents.turn(false);
    assert.deepEqual(agents.view(), { state: "off" });
    assert.equal(await listens(portIn(address)), false);
    await agents.turn(true);
    assert.deepEqual(onView(outside), { state: "on", address, key }, "agents keep what they have");
  }),
);

void test("a start of the app listens again with the same address and key", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const before = onView(outside);
    const later = await outside.again();
    try {
      assert.deepEqual(onView(later), before);
    } finally {
      await later.agents.quit();
    }
    assert.equal(await listens(portIn(before.address)), false);
  }),
);

void test("Revoke ends open connections at once, and the old key opens nothing", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const old = onView(outside);
    const agent = await agentOf(outside);
    const waiting = assert.rejects(agent.propose(GRID));
    await outside.card();
    await outside.agents.revoke();
    await waiting;
    assert.equal(outside.agents.job, undefined, "its card is gone");
    const now = onView(outside);
    assert.equal(now.address, old.address);
    assert.notEqual(now.key, old.key);
    assert.ok(!readFileSync(join(outside.data, OUTSIDE_FILE), "utf8").includes(old.key));
    const stale = { url: now.address, authorization: `Bearer ${old.key}` };
    await assert.rejects(connect(stale), /answered 401/);
    assert.match(await refusalOf((await agentOf(outside)).stateOf(1)), /knows no proposal/);
  }),
);

void test("Revoke while it is off makes a new key and lets nobody in", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const { address, key } = onView(outside);
    await outside.agents.turn(false);
    await outside.agents.revoke();
    assert.deepEqual(outside.agents.view(), { state: "off" });
    assert.equal(await listens(portIn(address)), false);
    await outside.agents.turn(true);
    assert.notEqual(onView(outside).key, key);
  }),
);

void test("a yes adds the job once, starts nothing, and its state is told", LIMIT, () =>
  inOutside(async (outside) => {
    const { agents, workspace } = outside;
    await agents.turn(true);
    const agent = await agentOf(outside);
    const came = agent.propose({ ...GRID, link: LINK });
    const { card, ...job } = await outside.card();
    assert.deepEqual(job, { ...GRID, link: LINK });
    assert.deepEqual(await workspace(listApplications), [], "nothing before the person's yes");
    const answered = await agents.answer({ card, allowed: true });
    const [made, ...more] = await workspace(listApplications);
    assert.ok(made !== undefined && more.length === 0);
    assert.deepEqual(answered, { added: String(made.id) });
    assert.deepEqual(
      [made.company, made.roleTitle, made.sourceUrl, made.status],
      [GRID.company, GRID.role, LINK, "needs_you"],
    );
    assert.deepEqual(await came, { proposal: 1, state: "needs_you" });
    assert.deepEqual(outside.added, [made.id]);
    assert.deepEqual(await workspace(runsOf(made.id)), []);
    assert.equal(await workspace(suggestedOutside(made.id)), true);
    assert.deepEqual(await agent.propose(GRID), { proposal: 1, state: "needs_you" });
    assert.deepEqual(await agents.answer({ card, allowed: true }), { ended: "gone" });
    assert.equal((await workspace(listApplications)).length, 1);
    await workspace(deleteApplication(outside.folder, made.id, join(outside.data, "aside")));
    assert.deepEqual(await agent.stateOf(1), { proposal: 1, state: "deleted" });
  }),
);

void test("a no holds, also after the app starts again", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const came = (await agentOf(outside)).propose({ ...GRID, link: LINK });
    const { card } = await outside.card();
    assert.deepEqual(await outside.agents.answer({ card, allowed: false }), { ended: "refused" });
    assert.match(await refusalOf(came), /said no/);
    const later = await outside.again();
    try {
      const agent = await agentOf(later);
      for (const job of [
        { ...GRID, link: LINK },
        { company: "HARBOR grid", role: "designer" },
      ])
        assert.match(await refusalOf(agent.propose(job)), /said no/);
      assert.deepEqual(await agent.stateOf(1), { proposal: 1, state: "notAdded" });
      assert.deepEqual(later.cards, []);
      assert.deepEqual(await outside.workspace(listApplications), []);
    } finally {
      await later.agents.quit();
    }
  }),
);

void test("one card waits at a time, and the same job again joins it", LIMIT, () =>
  inOutside(
    async (outside) => {
      await outside.agents.turn(true);
      const agent = await agentOf(outside);
      const waits = { proposal: 1, state: "waitsForYes" };
      assert.deepEqual(await agent.propose(GRID), waits);
      assert.deepEqual(await agent.propose({ ...GRID, link: LINK }), waits);
      assert.deepEqual(await agent.stateOf(1), waits);
      const other = { ...GRID, role: "Engineer" };
      assert.match(await refusalOf((await agentOf(outside)).propose(other)), /still waits/);
      const { card } = await outside.card();
      assert.deepEqual(await outside.agents.answer({ card: card + 1, allowed: true }), {
        ended: "gone",
      });
      assert.equal(outside.agents.job?.card, card);
      await outside.agents.answer({ card, allowed: false });
      assert.deepEqual(await agent.propose(other), { proposal: 2, state: "waitsForYes" });
    },
    { holdMs: 1 },
  ),
);

void test("an hour brings five cards at most, whatever key or name asks", LIMIT, () => {
  let now = 0;
  return inOutside(
    async (outside) => {
      const { agents } = outside;
      await agents.turn(true);
      const first = await agentOf(outside);
      for (let at = 0; at < OUTSIDE_AN_HOUR; at += 1) {
        await first.propose({ ...GRID, role: `Role ${at}` });
        await agents.answer({ card: (await outside.card()).card, allowed: false });
      }
      const more = { ...GRID, role: "One more" };
      assert.match(await refusalOf(first.propose(more)), /5 proposed jobs an hour/);
      await agents.revoke();
      await agents.turn(false);
      await agents.turn(true);
      const second = await agentOf(outside);
      assert.match(await refusalOf(second.propose(more)), /5 proposed jobs an hour/);
      now = 60 * 60_000;
      assert.deepEqual(await second.propose(more), { proposal: 1, state: "waitsForYes" });
    },
    { holdMs: 1, now: () => now },
  );
});

void test("a job with no names or another kind of address gets no card", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const agent = await agentOf(outside);
    for (const link of ["file:///etc/hosts", "javascript:alert(1)"])
      assert.match(await refusalOf(agent.propose({ ...GRID, link })), /not a web address/);
    assert.match(
      await refusalOf(agent.propose({ ...GRID, role: "\u200b" })),
      /plain names on one line/,
    );
    assert.deepEqual(outside.cards, []);
  }),
);

void test("Off takes the card back and adds nothing", LIMIT, () =>
  inOutside(async (outside) => {
    await outside.agents.turn(true);
    const came = (await agentOf(outside)).propose(GRID).catch(() => "cut off");
    const { card } = await outside.card();
    await outside.agents.turn(false);
    await came;
    assert.equal(outside.cards.at(-1), undefined);
    assert.deepEqual(await outside.agents.answer({ card, allowed: true }), { ended: "gone" });
    assert.deepEqual(await outside.workspace(listApplications), []);
  }),
);

void test("a port another program holds is said so, and another one takes its place", LIMIT, () =>
  inOutside(async (outside) => {
    const { agents } = outside;
    await agents.turn(true);
    const { address, key } = onView(outside);
    await agents.turn(false);
    const other = createServer();
    other.listen(portIn(address), "127.0.0.1");
    await once(other, "listening");
    try {
      await agents.turn(true);
      assert.deepEqual(agents.view(), { state: "portTaken" });
      await agents.otherPort();
      const now = onView(outside);
      assert.notEqual(now.address, address);
      assert.equal(now.key, key);
      assert.equal(outside.settings.current().outsideAgents?.port, portIn(now.address));
    } finally {
      other.close();
    }
  }),
);

void test("an Off that can't be saved still lets nobody in, and says so", LIMIT, () =>
  inOutside(async (outside) => {
    const { agents, data } = outside;
    await agents.turn(true);
    const { address } = onView(outside);
    mkdirSync(join(data, "settings.json.next"));
    await assert.rejects(agents.turn(false));
    assert.deepEqual(agents.view(), { state: "offNotSaved" });
    assert.equal(await listens(portIn(address)), false);
    await agents.revoke();
    assert.deepEqual(agents.view(), { state: "offNotSaved" });
    assert.equal(await listens(portIn(address)), false, "a new key does not undo the Off");
  }),
);

void test("a damaged key file keeps every agent out until Revoke makes a new key", LIMIT, () =>
  inOutside(async (outside) => {
    const { agents, data, failed } = outside;
    writeFileSync(join(data, OUTSIDE_FILE), "cut off");
    await agents.turn(true);
    assert.deepEqual(agents.view(), { state: "failed" });
    assert.equal(failed.length, 1);
    await agents.revoke();
    await agentOf(outside);
  }),
);
