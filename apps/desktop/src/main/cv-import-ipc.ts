// The IPC handlers of CV import's files. Each parses what the page sends before it is used
// (rule 26). The page never names a path: the main process owns the file dialog.
import { type BrowserWindow, dialog } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type CvFileRow,
  type DroppedFile,
  DroppedFilesSchema,
  RowIdSchema,
} from "../shared/import.ts";
import { ImportSaveSchema } from "../shared/import-review.ts";
import { AgentSchema } from "../shared/settings.ts";
import { addChosen } from "./cv-chosen.ts";
import { type CvImport, openCvImport } from "./cv-files.ts";
import type { ImportFlow } from "./cv-import-flow.ts";
import { handle } from "./ipc.ts";

async function addDropped(run: CvImport, files: readonly DroppedFile[]): Promise<CvFileRow[]> {
  let rows: CvFileRow[] = [];
  for (const file of files)
    rows = "bytes" in file ? await run.add([file]) : await run.addTooBig(file);
  return rows;
}

/** Serves one CV import at a time, which the page starts afresh each time it opens. */
export function serveCvImport(window: BrowserWindow, text: i18n, flow: ImportFlow): void {
  let run = openCvImport();
  handle(window, CHANNELS.startCvImport, Schema.Undefined, () => {
    run = openCvImport();
    flow.reset();
  });
  handle(window, CHANNELS.findCvEntries, AgentSchema, (to) => flow.find(run.read(), to));
  handle(window, CHANNELS.confirmCodexProvider, Schema.Undefined, () =>
    flow.confirmProvider(run.read()),
  );
  handle(window, CHANNELS.stopCvImport, Schema.Undefined, flow.stop);
  handle(window, CHANNELS.saveCvImport, ImportSaveSchema, flow.save);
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
