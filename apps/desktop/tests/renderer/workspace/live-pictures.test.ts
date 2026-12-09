// The pictures of the person's messages in the feed of an application (docs/t3/composer.md §6).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

void test("a message's pictures go into the feed with its words, and a message without one has none", () => {
  // Made-up data only (AGENTS.md, rule 8).
  const pictures = [
    { id: 4, name: "question.png" },
    { id: 5, name: "form.jpg" },
  ];
  const messages: JobView["messages"] = [
    { text: "Lead with the map work, please.", sentAt: at(26), pictures: [] },
    { text: "The form asks this.", sentAt: at(28), pictures },
  ];
  const shown = applicationOf({ ...view([run([])], { fillDue: false }), messages }, WORDS, NOW);
  assert.deepEqual(shown.feed.slice(-2), [
    { kind: "person", at: new Date(at(26)), text: "Lead with the map work, please." },
    { kind: "person", at: new Date(at(28)), text: "The form asks this.", pictures },
  ]);
});
