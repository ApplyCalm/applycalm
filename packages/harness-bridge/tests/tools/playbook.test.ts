// ac_playbook_get over MCP, as Codex calls it on the fill turn's server (ATS_PLAYBOOKS §1, and
// ARCHITECTURE §3.6). Claude chose these while the owner was away (PROGRESS, Questions 26).
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, type FillRun, PLAYBOOK, withRun, wordsOf } from "./fill-run.ts";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("playbook", body);

void test("ac_playbook_get gives the playbook of a system's page: its facts and its guidance, and no guard field", () =>
  withFill(async ({ server }) => {
    const result = await call(server, "ac_playbook_get", {
      url: "https://boards.greenhouse.io/kestrelmaps/jobs/4012",
    });
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, {
      playbook: {
        id: PLAYBOOK.id,
        name: PLAYBOOK.name,
        status: "draft",
        form_shape: "single_page",
        requires_login: false,
        guidance: PLAYBOOK.guidance,
      },
    });
  }));

void test("a page no playbook matches gets none", () =>
  withFill(async ({ server }) => {
    const result = await call(server, "ac_playbook_get", {
      url: "https://careers.kestrel.example/jobs/4012",
    });
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { playbook: null });
  }));

void test("an address that is not a web page's is refused, in words the agent can act on", () =>
  withFill(async ({ server }) => {
    for (const url of ["boards.greenhouse.io/kestrelmaps", "file:///boards.greenhouse.io/x"]) {
      const result = await call(server, "ac_playbook_get", { url });
      assert.equal(result?.isError, true);
      assert.match(result?.content[0]?.text ?? "", /https:\/\//);
    }
  }));

void test("its words say a playbook is guidance, and what to do with a button ApplyCalm refuses", () =>
  withFill(async ({ server }) => {
    const words = await wordsOf(server, "ac_playbook_get");
    assert.match(words, /never permission/);
    assert.match(words, /button_needs_human/);
  }));
