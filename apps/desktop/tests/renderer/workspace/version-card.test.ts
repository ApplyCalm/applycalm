// A version of the CV as the comparison shows it, with the changes its person turned off.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvVersion } from "../../../src/shared/two-models.ts";
import {
  changesOff,
  changesOn,
  versionCard,
} from "../../../src/renderer/workspace/version-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const change = (index: number) => ({ index, sources: ["Kestrel Maps"] });
const WAITING: CvVersion = {
  id: "7",
  name: "Frontend Engineer, Maps",
  agent: null,
  revision: "r",
  proposal: 1,
  card: {
    language: "en",
    name: "Rana Example",
    headline: "Engineer",
    sections: [
      {
        heading: "Kestrel Maps",
        lines: [
          { text: "Drew the maps.", was: "Drew maps.", change: change(0) },
          { text: "Led two people.", change: change(1) },
          { text: "Wrote the docs." },
        ],
      },
    ],
  },
};
const keptIn = (card: ReturnType<typeof versionCard>) =>
  card.sections.flatMap(({ lines }) => lines.map((line) => line.change?.kept));

void test("a change the person turned off on the card is off in the comparison", () => {
  const card = versionCard(WAITING, new Map([[1, false]]), "en");
  assert.deepEqual(keptIn(card), [true, false, undefined]);
  assert.equal(changesOn(card), 1);
  assert.equal(changesOn(versionCard(WAITING, new Map(), "en")), 2);
});

void test("a change the app keeps as off is off in the comparison, until its switch is moved", () => {
  const saved = { ...WAITING, off: [1] };
  assert.deepEqual(changesOff(versionCard(saved, new Map(), "en")), [1]);
  assert.deepEqual(changesOff(versionCard(saved, new Map([[1, true]]), "en")), []);
  assert.deepEqual(changesOff(versionCard(saved, new Map([[0, false]]), "en")), [0, 1]);
});

void test("an approved version shows what was approved, whatever the switches say since", () => {
  const card = versionCard({ ...WAITING, kept: [1] }, new Map([[1, false]]), "en");
  assert.deepEqual(keptIn(card), [false, true, undefined]);
});
