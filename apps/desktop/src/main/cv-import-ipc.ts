// The IPC handlers of CV import. Each parses what the page sends before it is used (rule 26). The
// page never names a path: the main process owns the file dialog.
import { basename } from "node:path";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { type BrowserWindow, dialog } from "electron";
import { Effect, Schema } from "effect";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import {
  AddCvFilesSchema,
  type CvFileRow,
  type DroppedFile,
  RowIdSchema,
} from "../shared/import.ts";
import { ImportSaveSchema } from "../shared/import-review.ts";
import {
  IMPORT_CHANNELS,
  ImportFieldSchema,
  ImportForSchema,
  StartFromSchema,
} from "../shared/import-state.ts";
import { AgentSchema } from "../shared/settings.ts";
import { addChosen } from "./cv-chosen.ts";
import type { CvImport } from "./cv-files.ts";
import { importFlow, type ImportFlowOptions } from "./cv-import-flow.ts";
import { type KeptImport, keptImport } from "./cv-import-kept.ts";
import { handle } from "./ipc.ts";
import type { SettingsKeeper } from "./settings-store.ts";

async function addDropped(run: CvImport, files: readonly DroppedFile[]): Promise<CvFileRow[]> {
  let rows: CvFileRow[] = [];
  for (const file of files)
    rows = "bytes" in file ? await run.add([file]) : await run.addTooBig(file);
  return rows;
}

const namesOf = (files: readonly DroppedFile[]) => files.map(({ name }) => name);

/** Whether application `id` is still there and at work, so a new CV is of use to it. */
const atWork = (id: number) =>
  statusOf(id).pipe(
    Effect.map((status) => AT_WORK.includes(status)),
    Effect.catchTag("ApplicationNotFound", () => Effect.succeed(false)),
  );

export type ServedImport = Pick<KeptImport, "quit" | "loses" | "settled">;

/** Serves the one CV import, which goes on while the person is on another page. */
export function serveCvImport(
  window: BrowserWindow,
  text: i18n,
  options: ImportFlowOptions & Pick<SettingsKeeper, "onSaved">,
): ServedImport {
  const kept = keptImport({
    flow: importFlow(options),
    atWork: (id) => options.workspace(atWork(id)),
    changed: () => {
      if (!window.isDestroyed()) window.webContents.send(IMPORT_CHANNELS.changed);
    },
  });
  options.onSaved(kept.settingsSaved);
  handle(window, IMPORT_CHANNELS.open, ImportForSchema, kept.open);
  handle(window, IMPORT_CHANNELS.keep, ImportFieldSchema, kept.keep);
  handle(window, IMPORT_CHANNELS.status, Schema.Undefined, kept.status);
  handle(window, CHANNELS.startCvImport, StartFromSchema, kept.startOver);
  handle(window, CHANNELS.findCvEntries, AgentSchema, kept.find);
  handle(window, CHANNELS.confirmCodexProvider, Schema.Undefined, kept.confirmProvider);
  handle(window, CHANNELS.stopCvImport, Schema.Undefined, kept.stop);
  handle(window, CHANNELS.saveCvImport, ImportSaveSchema, kept.save);
  handle(window, CHANNELS.addCvFiles, AddCvFilesSchema, ({ to, files }) =>
    kept.add(to, namesOf(files), (run) => addDropped(run, files)),
  );
  handle(window, CHANNELS.removeCvFile, RowIdSchema, (id) => kept.change((run) => run.remove(id)));
  handle(window, CHANNELS.chooseCvFiles, Schema.Undefined, async () => {
    const to = kept.at();
    const chosen = await dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: text.t("import.fileKinds"), extensions: ["pdf", "docx"] }],
    });
    const paths = chosen.filePaths;
    if (chosen.canceled) return kept.list();
    return kept.add(
      to,
      paths.map((path) => basename(path)),
      (run) => addChosen(run, paths),
    );
  });
  return { quit: kept.quit, loses: kept.loses, settled: kept.settled };
}
