import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { needGroups } from "../../src/phone-side/need-groups.ts";
import type { Need } from "../../src/phone-side/needs.ts";

const need = (application: string, kind: Need["kind"]): Need => ({
  application,
  company: "Northwind",
  role: null,
  kind,
  key: `${kind} ${application}`,
});

void test("what is ready to submit stands apart from what waits for an answer", () => {
  const [ready, question, site] = [need("3", "ready"), need("1", "question"), need("2", "site")];
  deepEqual(needGroups([question, ready, site]), { ready: [ready], answer: [question, site] });
  deepEqual(needGroups([]), { ready: [], answer: [] });
});

void test("an email or a pack that is ready is no form to submit", () => {
  const made: readonly Need[] = [
    { ...need("3", "ready"), key: "made:4", made: "email" },
    { ...need("4", "ready"), key: "made:5", made: "pack", onComputer: true },
  ];
  deepEqual(needGroups(made), { ready: [], answer: made });
});

void test("a form the phone may not touch is answered at the computer, so it has no button here", () => {
  const ready: Need = { ...need("3", "ready"), onComputer: true };
  deepEqual(needGroups([ready]), { ready: [], answer: [ready] });
});
