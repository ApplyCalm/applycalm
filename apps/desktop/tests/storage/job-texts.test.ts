// A text the page holds in no file, such as a paste too long for the message, goes with it as a
// document does (docs/t3/composer.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownMessages, toldAfterSite } from "@applycalm/core/attachments";
import { startRun } from "@applycalm/core/runs";
import { keptPictures } from "../../src/main/job-pictures.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const NAME = "pasted-text.txt";

async function ready(name: string) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const send = (text: string) =>
    keptPictures(workspace, folder, {
      application: String(application),
      text: "Read this.",
      pictures: [{ name: NAME, text, size: 9000 }],
    });
  return { folder, workspace, application, send };
}

void test("a pasted text is kept and told as text, whatever file it looks like", async () => {
  const { folder, workspace, application, send } = await ready("job-texts");
  const text = "%PDF- obj\n" + "سطر ".repeat(1500);
  assert.deepEqual(await send(text), { kept: true });
  const [message] = await workspace(shownMessages(application));
  assert.deepEqual(message?.documents, [{ id: 1, name: NAME, size: 9000 }]);
  await workspace(startRun(application, "codex"));
  const told = await workspace(toldAfterSite(folder, application));
  assert.deepEqual(told.documents, [{ name: NAME, text }]);
});

void test("a pasted text of blank lines keeps no message", async () => {
  const { workspace, application, send } = await ready("blank-texts");
  assert.deepEqual(await send("\n \n"), { kept: false, reason: "noText", picture: NAME });
  assert.deepEqual(await workspace(shownMessages(application)), []);
});
