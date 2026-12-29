// An export of the workspace with a change that starts while it copies.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { listOriginals } from "@applycalm/core/cv-originals";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { exportMarked } from "../../src/main/workspace-export.ts";
import type { Workspace } from "../../src/main/workspace.ts";

/** Waits until `done` says so, far longer than a step takes that nothing holds back. */
export async function longEnough(workspace: Workspace, folder: string, done: () => boolean) {
  for (let round = 0; round < 500 && !done(); round += 1) await workspace(listOriginals(folder));
}

/** Exports the workspace, and starts `change` just before or after the copy of its database. */
export async function exportedAround(
  { workspace, folder }: { readonly workspace: Workspace; readonly folder: string },
  when: "before" | "after",
  change: () => Promise<unknown>,
) {
  const places = join(folder, "..", "copies");
  mkdirSync(places);
  let changing: Promise<unknown> | undefined;
  const begin = async (moment: "before" | "after") => {
    const [copy] = readdirSync(places);
    if (changing !== undefined || copy === undefined || moment !== when) return;
    if (existsSync(join(places, copy, DATABASE_FILE)) !== (when === "after")) return;
    let over = false;
    changing = change().then(() => void (over = true));
    await longEnough(workspace, folder, () => over);
  };
  const watched: Workspace = async (effect) => {
    await begin("before");
    const done = await workspace(effect);
    await begin("after");
    return done;
  };
  const copy = await exportMarked({ workspace: watched, folder, failed: assert.ifError }, places);
  assert.ok(changing, "the change started during the export");
  await changing;
  return copy;
}
