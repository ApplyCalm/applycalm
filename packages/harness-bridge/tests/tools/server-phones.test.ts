// The agent has no way to the person's phones (ARCHITECTURE §8): no tool of any turn shows a
// code, allows a phone or lists one. The names below are every tool ApplyCalm gives an agent, so
// a new one is seen here first.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import { type HelperRunner, startHelperSessionTools } from "../../src/tools/helpers.ts";
import {
  startCvAskTools,
  startEmailTools,
  startFillTools,
  startFitTools,
  startImportTools,
  startJudgeTools,
  startListTools,
  startPackTools,
  startRunTools,
  startTailorTools,
  type ToolServer,
} from "../../src/tools/server.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");
const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });

const unused = () => Promise.reject(new Error("Nothing is called in this test."));
const nothing = () => undefined;
const BROWSER = { snapshot: unused, navigate: unused, act: unused, handsOver: false };
const HELPERS: HelperRunner = { delegate: unused, status: unused };
const EMPTY = { address: "https://jobs.example.com/", tree: "" };
const CV = { id: 1, title: "Engineer", summary: "Draws maps.", entries: [], skills: [] };

/** The server of each kind of turn, with everything it can be given. */
const servers = (folder: string): (() => Promise<ToolServer>)[] => {
  const scope = { folder, application: 1, run: 1 };
  return [
    () => startImportTools({ files: [], propose: nothing }),
    () => startCvAskTools({ keep: nothing }),
    () => startListTools({ page: listedPage(EMPTY, new Map()), wishes: [], keep: nothing }),
    () => startJudgeTools({ jobs: [], cvs: [], keep: nothing }),
    () => startTailorTools({ cv: CV, citable: new Set(), propose: nothing }),
    () => startFitTools(scope, nothing, HELPERS),
    () => startRunTools(scope, BROWSER, { answered: nothing, handedOver: nothing, site: nothing }),
    () => startFillTools(scope, BROWSER, { handedOver: nothing, asked: nothing }, []),
    () => startPackTools(scope),
    () => startEmailTools(scope),
    () => startHelperSessionTools(folder),
  ];
};

async function namesOf(server: ToolServer): Promise<readonly string[]> {
  try {
    const reply = await (await connect(server)).call("tools/list", {});
    return Schema.decodeUnknownSync(ToolList)(reply.result).tools.map((tool) => tool.name);
  } finally {
    await server.stop();
  }
}

void test("no turn's tools reach the phones the person allowed", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "no-phones-"));
  try {
    const names = new Set<string>();
    for (const start of servers(folder))
      for (const name of await namesOf(await start())) names.add(name);
    assert.deepEqual([...names].toSorted(), [
      "ac_ask_user",
      "ac_browser_act",
      "ac_browser_navigate",
      "ac_browser_snapshot",
      "ac_cv_ask",
      "ac_delegate",
      "ac_email_draft",
      "ac_experience_search",
      "ac_handoff",
      "ac_job_record",
      "ac_jobs_judged",
      "ac_jobs_listed",
      "ac_pack_prepare",
      "ac_playbook_get",
      "ac_problem_report",
      "ac_profile_get",
      "ac_profile_import_propose",
      "ac_qa_lookup",
      "ac_resume_list",
      "ac_resume_propose",
      "ac_resume_propose_diff",
      "ac_route_propose",
      "ac_send_to_user",
      "ac_site_confirm",
      "ac_task_status",
    ]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
