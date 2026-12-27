// What the person hears of a look that ended while they were elsewhere, and the name that tells two
// searches apart. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addLook } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import {
  ENTRY,
  flowOn,
  type Given,
  HERE,
  judged,
  LISTED,
  PROVIDER,
  SITE,
  started,
} from "./find-flow-setup.ts";

async function heard(turns: NonNullable<Given["turns"]>): Promise<readonly string[]> {
  const { flow, look, workspace, seen } = await flowOn({ turns });
  await workspace(addEntry(ENTRY));
  await look(started(await flow.here(HERE)));
  return seen.told;
}

void test("an end is told once, with whether it found jobs, was cut short or asks", async () => {
  const limit = new CodexTurnFailed({
    message: "",
    limit: { resetsAt: "2026-12-27T18:00:00.000Z" },
  });
  const cases = [
    ["1 found 2", [() => fakeHarness([LISTED]), () => fakeHarness([judged(2)])]],
    ["1 cut 0", [() => fakeHarness([], { fails: limit })]],
    ["1 asks 0", [() => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) })]],
  ] as const;
  for (const [news, turns] of cases) assert.deepEqual(await heard(turns), [news]);
});

void test("a page with nothing new says so", async () => {
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      () => fakeHarness([LISTED]),
      () => fakeHarness([judged(2)]),
      () => fakeHarness([LISTED]),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  await look(search);
  await flow.here({ ...HERE, search: String(search) });
  assert.equal((await look(search)).problem, "nothingNew");
  assert.deepEqual(seen.told, [`${search} found 2`, `${search} none 0`]);
});

void test("something added is told as a comparison, with how many jobs it compared", async () => {
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      () => fakeHarness([LISTED]),
      () => fakeHarness([judged(2)]),
      () => fakeHarness([judged(2)]),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  await look(search);
  await flow.addWish({ search: String(search), text: "Four days a week" });
  await look(search);
  assert.deepEqual(seen.told, [`${search} found 2`, `${search} compared 2`]);
});

void test("one the person stopped is no news to them", { timeout: 20_000 }, async () => {
  const atWork = Promise.withResolvers<void>();
  const { flow, look, seen } = await flowOn({
    turns: [
      () =>
        fakeHarness([LISTED], { waits: true }, undefined, () => {
          atWork.resolve();
          return Promise.resolve();
        }),
    ],
  });
  const search = started(await flow.here(HERE));
  await atWork.promise;
  await flow.stop(String(search));
  await look(search);
  assert.deepEqual(seen.told, []);
});

void test("a second search of one name takes the site of its first page into its name", async () => {
  const { flow, look, workspace } = await flowOn({
    turns: [() => fakeHarness([LISTED])],
    profile: false,
  });
  const [first, second] = [
    await workspace(addLook("Maps", ["Maps"])),
    await workspace(addLook("Maps", ["Maps"])),
  ];
  await flow.here({ ...HERE, search: String(second) });
  assert.equal((await look(second)).name, `Maps · ${SITE}`);
  await flow.here({ ...HERE, search: String(first) });
  assert.equal((await look(first)).name, "Maps");
});
