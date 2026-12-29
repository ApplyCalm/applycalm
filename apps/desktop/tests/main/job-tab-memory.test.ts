// What the app remembers of the applications that had the tab, which a delete ends. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabMemory } from "../../src/main/job-tab-memory.ts";

const reading = (application: number, named: readonly string[], led: readonly string[]) => ({
  application,
  reader: { namedHosts: () => named, ledHosts: () => led },
});

void test("the hosts of an application's readers are kept together, each application's apart", () => {
  const memory = tabMemory();
  memory.keep(reading(1, ["orchard-lane.example"], ["forms.example"]));
  memory.keep(reading(1, ["kestrel.example", "orchard-lane.example"], []));
  memory.keep(reading(2, ["westwood.example"], []));
  assert.deepEqual(memory.named(1), ["orchard-lane.example", "kestrel.example"]);
  assert.deepEqual(memory.led(1), ["forms.example"]);
  assert.deepEqual([memory.named(2), memory.led(2)], [["westwood.example"], []]);
});

void test("nothing of a deleted application stays, also once the reader it had closes", () => {
  const memory = tabMemory();
  for (const application of [1, 2]) {
    memory.uses(application);
    memory.keep(reading(application, ["orchard-lane.example"], ["forms.example"]));
  }
  memory.drop(1);
  memory.keep(reading(1, ["orchard-lane.example"], ["forms.example"]));
  memory.uses(1);
  assert.deepEqual([...memory.had()], [2]);
  assert.deepEqual([memory.named(1), memory.led(1)], [[], []]);
  assert.deepEqual(memory.named(2), ["orchard-lane.example"]);
});
