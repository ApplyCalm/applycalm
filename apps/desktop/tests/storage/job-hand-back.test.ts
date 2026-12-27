// Fill the form again, pressed on a form whose page is gone (Next 888): the fill it makes due, and
// what a Stop that comes first leaves behind. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { handOff } from "@applycalm/core/fill";
import { dueTurn } from "@applycalm/core/fit";
import { forkApplication } from "@applycalm/core/forks";
import {
  endRun,
  listConfirmedSites,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { THE_PAGE } from "../../src/main/asker.ts";
import { filledAgain } from "../../src/main/job-hand-back.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill } from "./approved-fill.ts";
import { withPhones } from "./phone-desk.ts";

const FORM = "https://jobs.orchard.example/garden-planner/apply";

/** An application whose form was handed over as ready, on a page that is gone. */
async function gone(workspace: Workspace, folder: string) {
  const application = await approvedFill(workspace, folder, [FORM]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(handOff(fill, { reason: "ready_to_submit", message: "Read it." }));
  await workspace(endRun(fill, "ended"));
  return application;
}

/** Presses the button, where the request `stands` once its place in the queue comes. */
async function press(workspace: Workspace, application: number, stands: boolean) {
  const started: number[] = [];
  const runs = {
    handBack: async (id: number, ready: () => Promise<unknown>) => {
      if ((await ready()) !== undefined) started.push(id);
    },
  };
  const services = { runs, workspace, changed: () => undefined, formTab: () => undefined };
  const how = await filledAgain(
    services,
    String(application),
    async (_id, step) => step(Object.assign(() => stands, { unsent: () => true })),
    THE_PAGE,
  );
  return { how, started };
}

const kinds = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application))).flatMap((run) => run.events).map(({ kind }) => kind);

void test("the press makes the fill due and starts it, and a Stop before its turn leaves all as it was", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    assert.deepEqual(await press(workspace, application, false), { how: "done", started: [] });
    assert.equal((await kinds(workspace, application)).includes("formGone"), false);
    assert.equal(await workspace(statusOf(application)), "ready");
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "done", started: [application] });
    assert.equal((await kinds(workspace, application)).at(-1), "formGone");
    assert.equal(await workspace(dueTurn(application)), "fill");
  }));

void test("no fill starts on a site whose yes the person took back", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    for (const { id } of await workspace(listConfirmedSites))
      await workspace(revokeConfirmedSite(id));
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "notConfirmed", started: [] });
    assert.equal(await workspace(dueTurn(application)), "none");
  }));

void test("another application sent for the job is named as what holds the fill back", () =>
  withPhones(async ({ workspace, data }) => {
    const application = await gone(workspace, data);
    const copy = await workspace(forkApplication(data, application));
    await workspace(moveApplication(copy, "applied"));
    const pressed = await press(workspace, application, true);
    assert.deepEqual(pressed, { how: "otherSent", started: [] });
    assert.equal(await workspace(dueTurn(application)), "none");
  }));
