// Approves a waiting CV and dies at a named step, as a computer that loses power does. The test
// starts it as a process of its own. It counts Node's own file calls, so the app's code is real.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { createInstance } from "i18next";
import ar from "../../locales/ar/app.json" with { type: "json" };
import { saveApproval, toApprove } from "../../src/main/cv-approval.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

const [folder, application, step] = process.argv.slice(2);
if (folder === undefined || application === undefined) throw new Error("No application named.");

const die = () => process.kill(process.pid, "SIGKILL");
const { renameSync, rmSync } = fs;
fs.renameSync = (from, to) => {
  // The Word file's old copy is set aside, and the new one has not taken its place.
  if (step === "between files" && String(to).endsWith("resume.docx")) die();
  renameSync(from, to);
  // resume.json is the last file, so every file is in place and the approval is not kept yet.
  if (step === "before the approval" && String(to).endsWith("resume.json")) die();
};
fs.rmSync = (file, options) => {
  // The approval is kept, and the files it replaced still lie beside the new ones.
  if (step === "after the approval") die();
  rmSync(file, options);
};
syncBuiltinESMExports();

const messages = createInstance();
await messages.init({ resources: { ar: { app: ar } }, lng: "ar", defaultNS: "app" });
const workspace = openWorkspace(folder);
const approval = await workspace(toApprove(Number(application), [], messages));
await workspace(saveApproval(folder, messages, approval, Buffer.from("new PDF")));
throw new Error(`Nothing stopped the approval at: ${step}`);
