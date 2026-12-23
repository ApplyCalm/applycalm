// The IPC handlers of the CVs page. Each parses what the page sends before it is used (rule 26).
import { type BrowserWindow, dialog, shell } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { sendOriginal } from "@applycalm/core/cv-originals";
import type { FontFile } from "@applycalm/resume-engine/print";
import { CHANNELS } from "../shared/bridge.ts";
import { SheetInputSchema } from "../shared/cv-sheet.ts";
import {
  CvEditInputSchema,
  CvIdSchema,
  CvSentInputSchema,
  CvTemplateInputSchema,
} from "../shared/cvs.ts";
import { cvToEdit, saveCvEdit, saveCvTemplate } from "./cv-edit.ts";
import { attachOwnFile, removeCvAndFile, showOwnFile } from "./cv-own-file.ts";
import { listCvRows } from "./cvs-view.ts";
import { handle } from "./ipc.ts";
import { sheetPicture } from "./print-cv.ts";
import type { Workspace } from "./workspace.ts";

/** What the CVs page reads its CVs from, and draws each sheet with. */
export interface CvsSources {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each CV's own file. */
  readonly folder: string;
  /** The main process's messages, which hold each CV language's words. */
  readonly messages: i18n;
  /** The CV faces from the folder the build put them in. */
  readonly faces: () => Promise<FontFile[]>;
  /** Reports a file that stayed behind once its CV is gone. */
  readonly failed: (error: unknown) => void;
}

/** Serves the person's own file of a CV. The main process owns the box that chooses one. */
function serveOwnFiles(window: BrowserWindow, { workspace, folder, messages }: CvsSources): void {
  const place = { workspace, folder };
  handle(window, CHANNELS.addCvOwnFile, CvIdSchema, async (id) => {
    const chosen = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      filters: [{ name: messages.t("import.fileKinds"), extensions: ["pdf", "docx"] }],
    });
    const [path] = chosen.filePaths;
    return chosen.canceled || path === undefined
      ? "closed"
      : attachOwnFile(place, Number(id), path);
  });
  handle(window, CHANNELS.chooseCvSent, CvSentInputSchema, ({ id, own }) =>
    workspace(sendOriginal(Number(id), own)),
  );
  handle(window, CHANNELS.showCvOwnFile, CvIdSchema, (id) =>
    showOwnFile(place, Number(id), (path) => shell.showItemInFolder(path)),
  );
}

/** Serves the CVs page from the workspace's file (ARCHITECTURE §6). */
export function serveCvs(window: BrowserWindow, sources: CvsSources): void {
  const { workspace, folder, messages, faces, failed } = sources;
  serveOwnFiles(window, sources);
  handle(window, CHANNELS.listCvs, Schema.Undefined, () => workspace(listCvRows(messages, folder)));
  handle(window, CHANNELS.cvToEdit, CvEditInputSchema.fields.id, (id) =>
    workspace(cvToEdit(id, messages)),
  );
  handle(window, CHANNELS.saveCv, CvEditInputSchema, (input) => workspace(saveCvEdit(input)));
  handle(window, CHANNELS.chooseCvTemplate, CvTemplateInputSchema, (input) =>
    workspace(saveCvTemplate(input)),
  );
  handle(window, CHANNELS.removeCv, CvEditInputSchema.fields.id, (id) =>
    removeCvAndFile({ workspace, folder }, Number(id), failed),
  );
  handle(window, CHANNELS.cvSheet, SheetInputSchema, async ({ cv, scale }) =>
    sheetPicture(cv, await faces(), scale),
  );
}
