// A job an agent outside ApplyCalm suggests, beside applications the person keeps for that job
// (ARCHITECTURE §3.7 and §5): the agent adds nothing to them, and starts and sends none of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listApplications, statusOf } from "@applycalm/core/applications";
import { deletedIn, deleteApplication } from "@applycalm/core/delete";
import { startUnlessHeld } from "@applycalm/core/delivery";
import { familyOf, forkHold } from "@applycalm/core/fork-hold";
import { forkApplication } from "@applycalm/core/forks";
import { runsOf, startRun } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { keepIn, type KeptProposal, marksOf, newKept } from "../../src/main/outside-file.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { agentOf, inOutside, LIMIT, type Outside } from "./outside-setup.ts";

const PROPOSAL = 4711;

/** An application with a copy for another CV, and the names an agent outside knows its job by. */
async function pair({ workspace, folder }: Outside) {
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const made = await workspace(forkApplication(folder, first));
  const row = (await workspace(listApplications)).find(({ id }) => id === first);
  assert.ok(row !== undefined);
  const { company, roleTitle: role, createdAt } = row;
  assert.ok(company !== null && role !== null);
  return { first, made, createdAt, job: { company, role } };
}

/** Such a pair, of which the agent suggested the first and the person added it. */
async function suggestedPair(outside: Outside) {
  const { createdAt, ...two } = await pair(outside);
  const { key } = newKept();
  const added = { application: two.first, createdAt };
  const proposal: KeptProposal = { proposal: PROPOSAL, ...marksOf(key, two.job), yes: true, added };
  await keepIn(outside.data, { key, proposals: [proposal] });
  return two;
}

/** All that is kept of the two, which nothing an agent outside does may change. */
const keptOf = async ({ workspace }: Outside, ids: readonly number[]) => {
  const all = [];
  for (const id of ids)
    all.push({
      status: await workspace(statusOf(id)),
      runs: await workspace(runsOf(id)),
      family: await workspace(familyOf(id)),
      hold: await workspace(forkHold(id)),
    });
  return all;
};

void test(
  "a suggested job starts, sends and joins no application kept for the same job",
  LIMIT,
  () =>
    inOutside(async (outside) => {
      const { agents, workspace } = outside;
      const { first, made, job } = await pair(outside);
      await workspace(moveApplication(first, "applied"));
      const before = await keptOf(outside, [first, made]);
      assert.deepEqual(before[1]?.hold?.sent, [{ id: first, state: "sent" }]);
      await agents.turn(true);
      const agent = await agentOf(outside);
      const came = agent.propose(job);
      const { card } = await outside.card();
      const answer = await agents.answer({ card, allowed: true });
      await came;
      assert.ok("added" in answer);
      const added = Number(answer.added);
      assert.ok(![first, made].includes(added), "an application of its own, as from a pasted link");
      assert.deepEqual(await workspace(familyOf(added)), []);
      assert.deepEqual(await workspace(runsOf(added)), []);
      assert.equal(await workspace(statusOf(added)), "needs_you");
      assert.deepEqual(await keptOf(outside, [first, made]), before);
      const started = await workspace(startUnlessHeld(made, startRun(made, "codex")));
      assert.equal(started, undefined, "the copy still waits for its person");
    }),
);

void test(
  "an agent outside hears of the job it suggested alone, never of a copy of it",
  LIMIT,
  () =>
    inOutside(async (outside) => {
      const { agents, workspace, cards } = outside;
      const { first, made, job } = await suggestedPair(outside);
      await workspace(moveApplication(made, "applied"));
      const before = await keptOf(outside, [first, made]);
      await agents.turn(true);
      const agent = await agentOf(outside);
      const state = await workspace(statusOf(first));
      assert.notEqual(state, "applied");
      for (const came of [await agent.propose(job), await agent.stateOf(PROPOSAL)])
        assert.deepEqual(came, { proposal: PROPOSAL, state });
      assert.deepEqual(cards, [], "the same job brings no second card");
      assert.deepEqual(await keptOf(outside, [first, made]), before);
    }),
);

void test(
  "a suggested job the person deleted reads as deleted while a copy of it lives",
  LIMIT,
  () =>
    inOutside(async (outside) => {
      const { agents, folder, workspace, cards } = outside;
      const { first, made, job } = await suggestedPair(outside);
      await workspace(moveApplication(made, "applied"));
      await workspace(deleteApplication(folder, first, deletedIn(folder, first)));
      await agents.turn(true);
      const agent = await agentOf(outside);
      for (const came of [await agent.stateOf(PROPOSAL), await agent.propose(job)])
        assert.deepEqual(came, { proposal: PROPOSAL, state: "deleted" });
      assert.deepEqual(cards, []);
      assert.equal(await workspace(statusOf(made)), "applied", "the copy stays as it was");
    }),
);
