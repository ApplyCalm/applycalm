import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv, listCvs } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import { proposeRoute, startRun } from "@applycalm/core/runs";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Effect } from "effect";
import { Statement } from "effect/sql";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const link = "https://jobs.example.com/maps";
const shared = "Drew street maps";
const privateLine = "Edited a private atlas";

async function choose(folder: string, workspace: Workspace) {
  const application = await workspace(
    addApplication({
      sourceUrl: link,
      company: null,
      roleTitle: null,
      location: null,
      status: "in_progress",
    }),
  );
  await workspace(
    recordJob(folder, application, {
      company: "Kestrel Maps",
      role: "Cartographer",
      description: "Draw maps.",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  const entry = await workspace(
    addEntry({
      type: "role",
      org: "Sample Maps",
      title: "Cartographer",
      startDate: null,
      endDate: null,
      bullets: [shared],
      skills: [],
      useInCvs: true,
      roleId: null,
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Maps",
      language: "en",
      title: "Cartographer",
      summary: "",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  await workspace(
    proposeCv(run, {
      cv,
      reasons: ["Map work"],
      fit: { strengths: [], gaps: [] },
    }),
  );
  await workspace(chooseCv(application, cv));
  return application;
}

async function taskFor(folder: string, workspace: Workspace, application: number) {
  const { scope } = await tailoringTurn(
    {
      folder,
      workspace,
      changed: () => undefined,
      appLanguage: () => "en",
      playbooks: [],
      runTurn: async () => false,
      runIfIdle: async () => false,
    },
    application,
    link,
  );
  const words =
    typeof scope.turn === "function" ? await scope.turn(new AbortController().signal) : scope.turn;
  return words.task;
}

void test("tailoring can read the chosen CV while a tool server holds a write", async () => {
  const folder = testFolder("job-tailor");
  const workspace = openWorkspace(folder);
  const application = await choose(folder, workspace);
  const writer = new DatabaseSync(join(folder, DATABASE_FILE));
  try {
    writer.exec("BEGIN IMMEDIATE");
    assert.ok((await taskFor(folder, workspace, application)).includes(shared));
  } finally {
    writer.close();
  }
});

// Another connection can save the new wording only together with the person's exclusion.
function exclude(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  db.exec("UPDATE cvs SET entry_ids_json = '[]'");
  db.prepare("UPDATE experience_items SET use_in_cvs = 0, verified_bullets_json = ?").run(
    JSON.stringify([privateLine]),
  );
  db.exec("COMMIT");
}

for (const read of [1, 2]) {
  void test(`a profile edit before entry read ${read} cannot send excluded text for tailoring`, async () => {
    const folder = testFolder("job-tailor");
    const workspace = openWorkspace(folder);
    const application = await choose(folder, workspace);
    const editor = new DatabaseSync(join(folder, DATABASE_FILE));
    try {
      editor.exec("PRAGMA busy_timeout = 0");
      let reads = 0;
      const edit: Statement.Transformer = (statement) =>
        Effect.sync(() => {
          if (statement.compile()[0].includes("FROM experience_items") && ++reads === read) {
            exclude(editor);
          }
          return statement;
        });
      const task = await taskFor(
        folder,
        (effect) =>
          workspace(effect.pipe(Effect.provideService(Statement.CurrentTransformer, edit))),
        application,
      );
      assert.ok(reads >= read);
      assert.deepEqual((await workspace(listCvs))[0]?.entryIds, []);
      assert.ok(!task.includes(privateLine), "The agent received the excluded edit");
      assert.ok(task.includes(shared));
    } finally {
      editor.close();
    }
  });
}
