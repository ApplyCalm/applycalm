// Lists whose label the page forgot to tie to them, each with an answer beside its field, on a real
// Chromium tab: the agent chooses in one, and the other stays the person's (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsReadInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const select = (name: string, means: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  means,
  option,
});

void test("a list with no name stays the person's once they picked in it", LIMIT, async () => {
  const { answers, kept, tree } = await actsReadInHost(
    freshFolder("nameless-lists"),
    forms.pageUrl("nameless-lists"),
    // The read says what stands beside each, and hides the person's answer.
    [
      select("Newspaper", "How the person heard about the job", "Job site"),
      select("[hidden]", "How the person heard about the job", "Mill Trust"),
      // The empty list of a date asks what the one before it does.
      select("Date of birth", "The year the job starts", "1990"),
    ],
  );
  const refused = { refused: "sensitive_field" };
  assert.deepEqual(answers, [{ acted: true }, refused, refused]);
  assert.deepEqual(kept, { heard: "Job site", bank: "Cedar Trust", month: "Frimaire", year: "" });
  for (const picked of ["Cedar Trust", "Frimaire"])
    assert.equal(tree.includes(picked), false, tree);
});
