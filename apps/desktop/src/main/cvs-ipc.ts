// The IPC handlers of the CVs page. Each parses what the page sends before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { removeCv } from "@applycalm/core/remove-cv";
import type { FontFile } from "@applycalm/resume-engine/print";
import { CHANNELS } from "../shared/bridge.ts";
import { SheetInputSchema } from "../shared/cv-sheet.ts";
import { CvEditInputSchema, CvTemplateInputSchema } from "../shared/cvs.ts";
import { cvToEdit, saveCvEdit, saveCvTemplate } from "./cv-edit.ts";
import { listCvRows } from "./cvs-view.ts";
import { handle } from "./ipc.ts";
import { sheetPicture } from "./print-cv.ts";
import type { Workspace } from "./workspace.ts";

/** What the CVs page reads its CVs from, and draws each sheet with. */
export interface CvsSources {
  readonly workspace: Workspace;
  /** The main process's messages, which hold each CV language's words. */
  readonly messages: i18n;
  /** The CV faces from the folder the build put them in. */
  readonly faces: () => Promise<FontFile[]>;
}

/** Serves the CVs page from the workspace's file (ARCHITECTURE §6). */
export function serveCvs(window: BrowserWindow, { workspace, messages, faces }: CvsSources): void {
  handle(window, CHANNELS.listCvs, Schema.Undefined, () => workspace(listCvRows(messages)));
  handle(window, CHANNELS.cvToEdit, CvEditInputSchema.fields.id, (id) =>
    workspace(cvToEdit(id, messages)),
  );
  handle(window, CHANNELS.saveCv, CvEditInputSchema, (input) => workspace(saveCvEdit(input)));
  handle(window, CHANNELS.chooseCvTemplate, CvTemplateInputSchema, (input) =>
    workspace(saveCvTemplate(input)),
  );
  handle(window, CHANNELS.removeCv, CvEditInputSchema.fields.id, (id) =>
    workspace(removeCv(Number(id))),
  );
  handle(window, CHANNELS.cvSheet, SheetInputSchema, async ({ cv, scale }) =>
    sheetPicture(cv, await faces(), scale),
  );
}
