// What a job turn reads of the person's: the app's language is the one Settings holds as the turn
// starts, not one the person picked while the turn read their messages and pictures (§12.4).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Language } from "../../src/shared/settings.ts";
import { addApplication } from "@applycalm/core/applications";
import { messagesTo, toldAfterSiteTo } from "../../src/main/job-told.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("a turn reads the app's language as it starts, before the person's messages", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-told-"));
  try {
    const opened = openWorkspace(folder);
    const application = await opened(
      addApplication({
        company: "Orchard Lane",
        roleTitle: "Support Engineer",
        location: null,
        sourceUrl: "https://orchard-lane.example/careers/support-engineer",
        status: "in_progress",
      }),
    );
    let language: Language = "en";
    // The person picks Arabic in Settings while the turn reads what they wrote.
    const workspace: typeof opened = (effect) => {
      language = "ar";
      return opened(effect);
    };
    const next = { workspace, folder, appLanguage: () => language, changed: () => undefined };
    language = "en";
    assert.equal((await messagesTo(next, application)).appLanguage, "en");
    language = "en";
    assert.equal((await toldAfterSiteTo(next, application)).appLanguage, "en");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
