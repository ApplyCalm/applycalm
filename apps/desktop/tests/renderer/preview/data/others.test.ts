import assert from "node:assert/strict";
import { test } from "node:test";
import { OTHERS } from "../../../../src/renderer/preview/data/others.ts";
import type { Kept } from "../../../../src/renderer/preview/model.ts";

const ids = (records: readonly Kept[]) => records.map((kept) => kept.id);
const sent = OTHERS.filter((kept) => kept.status === "applied" || kept.status === "interview");
const fileFor = (id: string) => `Maya-Haddad-CV-${id.charAt(0).toUpperCase()}${id.slice(1)}.pdf`;

/** The kind of event a record ends on, given the status its row shows. */
function lastKind(kept: Kept): string {
  if (kept.status === "inbox") return "saved";
  if (kept.status === "applied") return "applied";
  return `moved to ${kept.status}`;
}

void test("a record's last event is when its row says it last changed", () => {
  const late = OTHERS.filter((kept) => kept.events.at(-1)?.at.getTime() !== kept.changed.getTime());
  assert.deepEqual(ids(late), []);
});

void test("a record's events come in the order they happened", () => {
  const unordered = OTHERS.filter((kept) =>
    kept.events.some((event, i) => event.at < (kept.events[i - 1]?.at ?? event.at)),
  );
  assert.deepEqual(ids(unordered), []);
});

void test("a record ends on the event that gave its row its status", () => {
  for (const kept of OTHERS) {
    const last = kept.events.at(-1);
    const kind = last?.kind === "moved" ? `moved to ${last.to}` : last?.kind;
    assert.equal(kind, lastKind(kept), kept.id);
  }
});

void test("an application that was sent keeps its CV and the day it was sent", () => {
  assert.ok(sent.length > 0, "no application was sent");
  for (const kept of sent) {
    assert.equal(kept.cv?.file, fileFor(kept.id), kept.id);
    assert.ok(
      kept.events.some((event) => event.kind === "applied"),
      `${kept.id} keeps no day it was sent`,
    );
  }
});

void test("an application in the inbox has sent nothing", () => {
  const inbox = OTHERS.filter((kept) => kept.status === "inbox");
  assert.ok(inbox.length > 0, "the inbox is empty");
  for (const kept of inbox) {
    assert.equal(kept.cv, undefined, kept.id);
    assert.deepEqual(kept.answers, [], kept.id);
  }
});
