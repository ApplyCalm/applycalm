// Take control in the browser pane, as the main process hears it (ARCHITECTURE §4.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { takeOnShow } from "../../src/main/take-control.ts";

void test("Take control acts on the open application alone, whatever the page asks", async () => {
  const taken: number[] = [];
  let open: number | undefined = 1;
  const take = takeOnShow(
    () => open,
    async ({ turnId }) => void taken.push(turnId),
  );
  await take({ application: "1", turnId: 11 });
  await take({ application: "2", turnId: 22 });
  open = undefined;
  await take({ application: "1", turnId: 12 });
  assert.deepEqual(taken, [11]);
});
