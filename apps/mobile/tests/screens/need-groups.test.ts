import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { needGroups } from "../../src/screens/need-groups.ts";
import type { Need } from "../../src/screens/need-lines.ts";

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

void test("a form the phone may not touch is answered at the computer, so it has no button here", () => {
  const ready: Need = { ...need("3", "ready"), onComputer: true };
  deepEqual(needGroups([ready]), { ready: [], answer: [ready] });
});
