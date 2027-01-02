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
import { ImportSaveSchema } from "@applycalm/core/import-review";
import {
  IMPORT_CHANNELS,
  ImportFieldSchema,
  ImportForSchema,
  StartFromSchema,
} from "../shared/import-state.ts";
import { AgentSchema } from "../shared/settings.ts";
import { addChosen } from "./cv-chosen.ts";
import type { CvImport } from "./cv-files.ts";
import type { ServedBuild } from "./cv-build-ipc.ts";
import { draftsOf } from "./cv-drafts.ts";
import { GivenDraftSchema } from "./cv-given-draft.ts";
import { importFlow, type ImportFlowOptions } from "./cv-import-flow.ts";
import { type KeptImport, keptImport } from "./cv-import-kept.ts";
import { handle, handlePhone } from "./ipc.ts";
import type { ToolReading } from "./own-tools.ts";
import { PHONE_IMPORT } from "./phone-calls.ts";
import { phoneImport, PhoneImportInputs } from "./phone-import.ts";
import type { ServedPhones } from "./phones-ipc.ts";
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

export interface ServedImport extends Pick<KeptImport, "quit" | "loses" | "settled"> {
  readonly kept: KeptImport;
  /** Tells every page that the import moved on, or the CV built with the agent did. */
  readonly tell: () => void;
  /** Names the CV built with the agent, which is served after the browser it reads. */
  readonly goesOnWith: (build: ServedBuild) => void;
  /** What a phone hears of it with what waits. */
  readonly cvImport: () => ReturnType<ReturnType<typeof phoneImport>["told"]>;
  /** Ends what a phone the person allows no more began. */
  readonly phonesChanged: () => void;
}

/** What a phone does with the import. */
function servePhones(kept: KeptImport, { agentOf, toolsNow, failed }: ImportServices) {
  const agentNow = () => agentOf(undefined);
  const phones = phoneImport({ kept, agentOf: agentNow, tools: toolsNow, failed });
  handlePhone(PHONE_IMPORT.give, PhoneImportInputs.give, phones.give);
  handlePhone(PHONE_IMPORT.look, Schema.Undefined, phones.look);
  handlePhone(PHONE_IMPORT.read, PhoneImportInputs.read, phones.read);
  handlePhone(PHONE_IMPORT.stop, PhoneImportInputs.press, phones.stop);
  handlePhone(PHONE_IMPORT.drop, PhoneImportInputs.press, phones.drop);
  handlePhone(PHONE_IMPORT.save, PhoneImportInputs.save, phones.save);
  return phones;
}

interface ImportServices extends ImportFlowOptions, Pick<SettingsKeeper, "onSaved"> {
  /** What the person set for the AIs' own tools, as it is now. */
  readonly toolsNow: () => ToolReading;
  readonly failed: (error: unknown) => void;
  /** Phone access, once it is served. */
  readonly phonesNow: () => Pick<ServedPhones, "listChanged"> | undefined;
}

/** Serves the one CV import, which goes on while the person is on another page. */
export async function serveCvImport(
  window: BrowserWindow,
  text: i18n,
  options: ImportServices,
): Promise<ServedImport> {
  const { workspace, failed, phonesNow } = options;
  const drafts = draftsOf({ workspace, part: "import", schema: GivenDraftSchema, failed });
  let build: ServedBuild | undefined;
  let changes = 0;
  const tell = () => {
    changes += 1;
    if (!window.isDestroyed()) window.webContents.send(IMPORT_CHANNELS.changed);
    phonesNow()?.listChanged();
  };
  const kept = keptImport({
    flow: importFlow({ ...options, givenSent: () => build?.sent() }),
    atWork: (id) => options.workspace(atWork(id)),
    changed: tell,
    draft: drafts,
    built: (cvs, unsaid) => build?.saved(cvs, unsaid),
  });
  const before = await drafts.load();
  if (before !== undefined) await kept.restore(before);
  options.onSaved(kept.settingsSaved);
  const status = () => kept.status() ?? build?.status() ?? null;
  handle(window, IMPORT_CHANNELS.status, Schema.Undefined, status);
  serveSteps(window, text, kept);
  const { told, phonesChanged } = servePhones(kept, options);
  return {
    kept,
    cvImport: () => told(changes),
    phonesChanged,
    tell,
    goesOnWith: (served) => {
      build = served;
    },
    quit: async () => {
      await kept.quit();
      await drafts.settled();
    },
    loses: () => kept.loses() ?? (build?.loses() ? "review" : undefined),
    settled: () => {
      const under = [kept.settled(), drafts.settled(), build?.settled()].flatMap(
        (one) => one ?? [],
      );
      return under.length === 0 ? undefined : Promise.all(under).then(() => undefined);
    },
  };
}

/** What the buttons of the import's page do. */
function serveSteps(window: BrowserWindow, text: i18n, kept: KeptImport) {
  handle(window, IMPORT_CHANNELS.open, ImportForSchema, kept.open);
  handle(window, IMPORT_CHANNELS.keep, ImportFieldSchema, kept.keep);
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
}
