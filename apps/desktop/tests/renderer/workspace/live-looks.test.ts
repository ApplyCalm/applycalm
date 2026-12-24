// The feed's line for the applications an agent looked at (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { withLook } from "../../../src/renderer/workspace/live-looks.ts";
import type { LookedAt } from "../../../src/shared/looked-at.ts";

const AT = "2026-12-24T09:00:00.000Z";
const GRID = { id: 2, company: "Harbor Grid", role: "Designer" };
const MAPS = { id: 3, company: "Kestrel Maps", role: "Designer" };
const TWIN = { ...MAPS, id: 4 };
const look = (part: Partial<LookedAt>): LookedAt => ({
  kind: "lookedAt",
  how: "found",
  applications: [],
  named: [],
  at: AT,
  ...part,
});
const looks = (events: readonly LookedAt[], before: readonly FeedItem[] = []) =>
  events.reduce<readonly FeedItem[]>((items, event) => withLook(items, event), before);

void test("looks in a row make one line, which names each application once and what was read of it", () => {
  const [line, ...more] = looks([
    look({ applications: [2, 3, 9], named: [GRID, MAPS], asksSteps: true }),
    look({ applications: [3, 4, 9], named: [MAPS, TWIN] }),
    look({ how: "read", applications: [3], named: [MAPS] }),
  ]);
  assert.deepEqual(more, []);
  assert.deepEqual(line, {
    kind: "lookedAt",
    at: new Date(AT),
    read: [MAPS],
    found: [GRID, TWIN],
    gone: [9],
    asksSteps: true,
    looks: 3,
  });
});

void test("a look after another entry starts a line of its own", () => {
  const said: FeedItem = { kind: "agent", at: new Date(AT), text: { en: "Hello", ar: "Hello" } };
  const feed = looks([look({ applications: [2], named: [GRID] })], [...looks([look({})]), said]);
  assert.deepEqual(
    feed.map(({ kind }) => kind),
    ["lookedAt", "agent", "lookedAt"],
  );
});
