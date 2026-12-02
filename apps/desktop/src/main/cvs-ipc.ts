// The IPC handlers of the CVs page. Each parses what the page sends before it is used (rule 26).
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { FontFile } from "@applycalm/resume-engine/print";
import { CHANNELS } from "../shared/bridge.ts";
import { PrintableCvSchema } from "../shared/cv-sheet.ts";
import { readCvFonts } from "./cv-fonts.ts";
import { handle } from "./ipc.ts";
import { sheetPicture } from "./print-cv.ts";

/** Serves the CVs page, drawing each sheet with the CV faces the build put in `fonts`. */
export function serveCvs(window: BrowserWindow, fonts: string): void {
  // The faces are read on the first sheet, and kept for the next ones.
  let faces: Promise<FontFile[]> | undefined;
  handle(window, CHANNELS.cvSheet, PrintableCvSchema, async (cv) => {
    faces ??= readCvFonts((face) => join(fonts, face.file));
    return sheetPicture(cv, await faces);
  });
}
