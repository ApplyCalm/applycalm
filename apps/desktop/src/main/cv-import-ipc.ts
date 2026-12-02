// The IPC handlers of CV import's files. Each parses what the page sends before it is used
// (rule 26). The page never names a path: the main process owns the file dialog.
import { open, readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { type BrowserWindow, dialog } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import {
  CV_FILE_BYTES_MAX,
  type CvFileRow,
  HEAD_BYTES,
  type DroppedFile,
  DroppedFilesSchema,
  RowIdSchema,
} from "../shared/import.ts";
import { type CvImport, openCvImport } from "./cv-files.ts";
import { handle } from "./ipc.ts";

async function addDropped(run: CvImport, files: readonly DroppedFile[]): Promise<CvFileRow[]> {
  let rows: CvFileRow[] = [];
  for (const file of files)
    rows = "bytes" in file ? await run.add([file]) : await run.addTooBig(file);
  return rows;
}

/** The first bytes of the file at `path`, which tell a PDF, without reading the rest. */
async function headOf(path: string): Promise<Uint8Array> {
  const file = await open(path);
  try {
    const head = new Uint8Array(HEAD_BYTES);
    const { bytesRead } = await file.read(head, 0, HEAD_BYTES, 0);
    return head.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** The files the person chose in the system's dialog, read one by one, too large ones unread. */
async function addChosen(run: CvImport, paths: readonly string[]): Promise<CvFileRow[]> {
  let rows: CvFileRow[] = [];
  for (const path of paths) {
    const name = basename(path);
    const { size } = await stat(path);
    rows =
      size > CV_FILE_BYTES_MAX
        ? await run.addTooBig({ name, size, head: await headOf(path) })
        : await run.add([{ name, bytes: new Uint8Array(await readFile(path)) }]);
  }
  return rows;
}

/** Serves one CV import at a time, which the page starts afresh each time it opens. */
export function serveCvImport(window: BrowserWindow, text: i18n): void {
  let run = openCvImport();
  handle(window, CHANNELS.startCvImport, Schema.Undefined, () => {
    run = openCvImport();
  });
  handle(window, CHANNELS.addCvFiles, DroppedFilesSchema, (files) => addDropped(run, files));
  handle(window, CHANNELS.removeCvFile, RowIdSchema, (id) => run.remove(id));
  handle(window, CHANNELS.chooseCvFiles, Schema.Undefined, async () => {
    const chosen = await dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: text.t("import.fileKinds"), extensions: ["pdf", "docx"] }],
    });
    return chosen.canceled ? run.list() : addChosen(run, chosen.filePaths);
  });
}
