// The applications a phone has open belong to the computer it is paired with.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JobDesk } from "../../src/jobs/desk.ts";
import {
  here,
  LIMIT,
  paired,
  state,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { callTo, give, JOB } from "./open-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";

void test("nothing of an application stays once the phone has no computer", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const desk = new JobDesk(at.link);
    const job = desk.job("7");
    job.listen(() => undefined);
    await give(guest, await callTo(guest, "getJob"), JOB);
    await until(() => job.shown().job);
    job.write(3, { text: "I love them.", save: false });
    assert.equal(desk.job("7"), job);
    await at.link.forget();
    await state(at.link, "alone");
    assert.deepEqual([desk.job("7").shown().job, desk.job("7").draft(3)], [undefined, undefined]);
  }),
);
