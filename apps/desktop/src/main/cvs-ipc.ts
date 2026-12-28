// The IPC handlers of the CVs page. Each parses what the page sends before it is used (rule 26).
import { type BrowserWindow, dialog, shell } from "electron";
import { Schema } from "effect";
import { sendOriginal } from "@applycalm/core/cv-originals";
import { CHANNELS } from "../shared/bridge.ts";
import { SheetInputSchema } from "../shared/cv-sheet.ts";
import {
  CvEditInputSchema,
  CvIdSchema,
  CvSentInputSchema,
  CvTemplateInputSchema,
} from "../shared/cvs.ts";
import { cvToEdit, saveCvForm, saveCvTemplate } from "./cv-edit.ts";
import { attachOwnFile, removeCvAndFile, showOwnFile } from "./cv-own-file.ts";
import { type CvsSources, listCvRows } from "./cvs-view.ts";
import { handle, handlePhone } from "./ipc.ts";
import { pdfPage } from "./pdf-page.ts";
import { PHONE_CVS } from "./phone-calls.ts";
import { phoneCvs, PhoneCvInputs } from "./phone-cvs.ts";
import { printCv, sheetPicture } from "./print-cv.ts";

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

/** Serves what a phone does with the person's CVs. */
function servePhoneCvs(sources: CvsSources): void {
  const calls = phoneCvs(sources, { print: printCv, draw: pdfPage });
  handlePhone(PHONE_CVS.open, PhoneCvInputs.open, calls.open);
  handlePhone(PHONE_CVS.picture, PhoneCvInputs.picture, calls.picture);
  handlePhone(PHONE_CVS.save, PhoneCvInputs.save, calls.save);
  handlePhone(PHONE_CVS.send, PhoneCvInputs.send, calls.send);
  handlePhone(PHONE_CVS.give, PhoneCvInputs.give, calls.give);
  handlePhone(PHONE_CVS.remove, PhoneCvInputs.remove, calls.remove);
}

/** Serves the CVs page from the workspace's file (ARCHITECTURE §6). */
export function serveCvs(window: BrowserWindow, sources: CvsSources): void {
  const { workspace, folder, messages, faces, failed } = sources;
  serveOwnFiles(window, sources);
  servePhoneCvs(sources);
  handle(window, CHANNELS.listCvs, Schema.Undefined, () => workspace(listCvRows(messages, folder)));
  handle(window, CHANNELS.cvToEdit, CvEditInputSchema.fields.id, (id) =>
    workspace(cvToEdit(id, messages)),
  );
  handle(window, CHANNELS.saveCv, CvEditInputSchema, (input) => workspace(saveCvForm(input)));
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
