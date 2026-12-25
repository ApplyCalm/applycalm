import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { stepsOf } from "../../../src/screens/application/steps.ts";
import { ANSWERED } from "../../jobs/open-here.ts";

const FREE: PhoneJob = { ...ANSWERED, waits: null, site: null, cvSaved: false, history: [] };
const past = (...whats: string[]) =>
  whats.map((what, at) => ({ what, at: `2026-12-25T09:0${at}:00.000Z` }));
const statesOf = (job: PhoneJob) => stepsOf(job)?.map(({ state }) => state);

void test("the four steps stand in the order the agent takes them", () => {
  deepEqual(
    stepsOf(FREE)?.map(({ step }) => step),
    ["site", "cv", "form", "submit"],
  );
  deepEqual(statesOf(FREE), ["now", "later", "later", "later"]);
});

void test("a step is done once the computer says so, and the next one is in hand", () => {
  for (const what of ["siteConfirmed", "boardConfirmed", "framedConfirmed"])
    deepEqual(statesOf({ ...FREE, history: past("readJob", what) }), [
      "done",
      "now",
      "later",
      "later",
    ]);
  const saved = { ...FREE, cvSaved: true, history: past("siteConfirmed", "savedCv") };
  deepEqual(statesOf(saved), ["done", "done", "now", "later"]);
  deepEqual(statesOf({ ...saved, waits: "ready" }), ["done", "done", "done", "now"]);
  const looked = past("siteConfirmed", "savedCv", "filled", "ready");
  deepEqual(statesOf({ ...saved, history: looked }), ["done", "done", "done", "now"]);
});

void test("Submit is never shown as done, as the computer does not say that it is", () => {
  const all = past("siteConfirmed", "savedCv", "filled", "ready");
  equal(stepsOf({ ...FREE, cvSaved: true, history: all })?.at(-1)?.state, "now");
});

void test("work on the form means the site was confirmed, once the history no longer says it", () => {
  const history = past("answered", "filled", "answered", "filled", "answered");
  deepEqual(statesOf({ ...FREE, cvSaved: true, history }), ["done", "done", "now", "later"]);
  deepEqual(statesOf({ ...FREE, cvSaved: true, waits: "form" }), ["done", "done", "now", "later"]);
});

void test("a site that is asked about again is the step in hand", () => {
  const site = { address: "https://jobs.example.com/1", domain: "example.com", asked: "x" };
  deepEqual(statesOf({ ...FREE, site, history: past("siteConfirmed") })?.[0], "now");
});

void test("no steps show where the facts do not tell them", () => {
  // The person applies by hand after a no to the site.
  equal(stepsOf({ ...FREE, history: past("siteConfirmed", "siteRefused") }), undefined);
  equal(stepsOf({ ...FREE, history: past("boardRefused") }), undefined);
  // The CV is approved, and nothing says what became of the site.
  equal(stepsOf({ ...FREE, cvSaved: true }), undefined);
  // A computer from before the history sends none.
  const { history: _history, ...older } = FREE;
  equal(stepsOf(older), undefined);
});
