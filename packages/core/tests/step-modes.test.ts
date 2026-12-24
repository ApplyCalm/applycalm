// Whether the agent asks before each step in an application's page (T3_FEATURES §4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { addApplication, ApplicationNotFound } from "../src/applications.ts";
import { chooseStepMode, stepModeOf } from "../src/step-modes.ts";
import { inStore, KESTREL } from "./filling.ts";
import { inFolder } from "./folder.ts";

void test("an application follows Settings until the person picks a mode for it, and keeps the last pick", () =>
  inFolder(async (folder) => {
    const [id, other] = await inStore(
      folder,
      Effect.all([
        addApplication(KESTREL),
        addApplication({ ...KESTREL, sourceUrl: "https://jobs.example.com/kestrel-maps/other" }),
      ]),
    );
    assert.equal(await inStore(folder, stepModeOf(id)), undefined);
    await inStore(folder, chooseStepMode(id, "ask"));
    assert.equal(await inStore(folder, stepModeOf(id)), "ask");
    await inStore(folder, chooseStepMode(id, "fill"));
    assert.equal(await inStore(folder, stepModeOf(id)), "fill");
    assert.equal(await inStore(folder, stepModeOf(other)), undefined);
  }));

void test("no mode is kept for an application that is gone", () =>
  inFolder(async (folder) => {
    const kept = await inStore(folder, Effect.result(chooseStepMode(7, "ask")));
    assert.ok(Result.isFailure(kept) && kept.failure instanceof ApplicationNotFound);
  }));
