import assert from "node:assert/strict";
import { test } from "node:test";
import { ProfileDesk } from "../../src/profile/profile-desk.ts";
import { here, LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";

const OF = { kind: "preferences" } as const;

void test("two screens share one open form, and the next opening starts anew", LIMIT, () =>
  here(async (at) => {
    const desk = new ProfileDesk(at.link, () => undefined);
    const form = desk.form(OF);
    assert.equal(desk.form({ kind: "preferences" }), form);
    assert.notEqual(desk.form({ kind: "contact" }), form);
    // A form that is over can still be on its way off the screen.
    form.drop();
    const next = desk.form(OF);
    assert.notEqual(next, form);
    desk.close(form);
    assert.equal(desk.form(OF), next);
    desk.close(next);
    assert.notEqual(desk.form(OF), next);
  }),
);
