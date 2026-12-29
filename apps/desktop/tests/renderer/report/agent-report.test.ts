// The report of a problem the agent picked from fixed lists: ApplyCalm's own words in the person's
// language, for each pair the agent can pick (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ProblemKind, ProblemTool } from "@applycalm/core/tool-problem";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { agentReport } from "../../../src/renderer/report/agent-report.ts";
import { TITLE_MAX } from "../../../src/shared/problem-report.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});

void test("the report names the tool and the problem, and leaves the rest to the person", () => {
  const report = agentReport(i18n.getFixedT("en"), { tool: "ac_browser_act", problem: "failed" });
  assert.deepEqual(report, {
    title: "ac_browser_act gave an error when it should have worked",
    happened:
      "Tool: ac_browser_act\nProblem: failed\n\nThe AI agent picked these two from fixed lists, and ApplyCalm wrote the text.",
    expected: "",
    details: undefined,
  });
});

void test("each pair has a title of its own in both languages, and a problem of no one tool names ApplyCalm", () => {
  for (const language of ["en", "ar"] as const) {
    const t = i18n.getFixedT(language);
    const titles = new Set<string>();
    for (const tool of ProblemTool.literals)
      for (const problem of ProblemKind.literals) {
        const { title, happened } = agentReport(t, { tool, problem });
        assert.ok(title.includes(tool === "other" ? "ApplyCalm" : tool), title);
        assert.ok(title.length <= TITLE_MAX);
        assert.doesNotMatch(`${title}${happened}`, /[{}]/);
        titles.add(title);
      }
    assert.equal(titles.size, ProblemTool.literals.length * ProblemKind.literals.length);
  }
});
