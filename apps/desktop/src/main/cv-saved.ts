// What Approve CV keeps beside resume.pdf in the application's folder: resume.json, the CV as it
// printed and its card as approved (ARCHITECTURE §7, step 4; Questions 13). The record reads the
// CV back from it to show what was sent (Questions 25).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { applicationFolder } from "@applycalm/core/applications";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Effect, Schema } from "effect";
import { PrintableCvSchema } from "../shared/cv-sheet.ts";
import { TailoredCvSchema } from "../shared/job.ts";
import type { Workspace } from "./workspace.ts";

export const SAVED = "resume.json";

/** What resume.json holds: the CV as printed, and its card as the person approved it. */
export const parseSaved = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ printed: PrintableCvSchema, card: TailoredCvSchema })),
);

/** The folder of application `id`, which recording its job made. */
export const folderOf = (folder: string, id: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(id);
    if (dir === null) return yield* Effect.die(new Error(`Application ${id} has no folder.`));
    return join(folder, dir);
  });

/** Application `id`'s CV as Approve CV printed it. It fails when none was saved. */
export async function savedPrint(
  workspace: Workspace,
  folder: string,
  id: number,
): Promise<PrintableCv> {
  const at = await workspace(folderOf(folder, id));
  return parseSaved(await readFile(join(at, SAVED), "utf8")).printed;
}
