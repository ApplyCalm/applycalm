// The IPC handlers of the CVs page. Each parses what the page sends before it is used (rule 26).
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import type { FontFile } from "@applycalm/resume-engine/print";
import { CHANNELS } from "../shared/bridge.ts";
import { PrintableCvSchema } from "../shared/cv-sheet.ts";
import { readCvFonts } from "./cv-fonts.ts";
import { listCvRows } from "./cvs-view.ts";
import { handle } from "./ipc.ts";
import { sheetPicture } from "./print-cv.ts";
import type { Workspace } from "./workspace.ts";

/** What the CVs page reads its CVs from, and draws each sheet with. */
export interface CvsSources {
  readonly workspace: Workspace;
  /** The main process's messages, which hold each CV language's words. */
  readonly messages: i18n;
  /** The folder the build put the CV faces in. */
  readonly fonts: string;
}

/** Serves the CVs page from the workspace's file (ARCHITECTURE §6). */
export function serveCvs(window: BrowserWindow, { workspace, messages, fonts }: CvsSources): void {
  handle(window, CHANNELS.listCvs, Schema.Undefined, () => workspace(listCvRows(messages)));
  // The faces are read on the first sheet, and kept for the next ones.
  let faces: Promise<FontFile[]> | undefined;
  handle(window, CHANNELS.cvSheet, PrintableCvSchema, async (cv) => {
    faces ??= readCvFonts((face) => join(fonts, face.file));
    return sheetPicture(cv, await faces);
  });
}
