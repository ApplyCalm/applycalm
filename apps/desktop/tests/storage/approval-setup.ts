// An application whose tailored CV waits on Approve CV, for the tests of saving and recovering it.
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import { createInstance } from "i18next";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };
import { saveEntry } from "../../src/main/profile-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { languageOfTag } from "../../src/shared/languages.ts";
import { testFolder } from "./folder.ts";

export const shared = "Measured distances";
export const before = "Drew train routes";
export const hidden = "Confidential railway survey";

async function profile(workspace: Workspace, language: "en" | "ar" | "ar-EG") {
  const common = { org: "Sample Geo", startDate: null, endDate: null, skills: [], useInCvs: true };
  const role = await workspace(
    addEntry({
      ...common,
      type: "role",
      roleId: null,
      title: "Cartographer",
      bullets: [shared],
    }),
  );
  const project = await workspace(
    addEntry({
      ...common,
      type: "project",
      roleId: role,
      title: "Railways",
      bullets: [before],
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Maps",
      language,
      title: "Cartographer",
      summary: "",
      entryIds: [role, project],
      template: "clean-classic",
    }),
  );
  const exclude = (editor: Workspace) =>
    editor(
      saveEntry({
        jobId: String(role),
        entryId: String(project),
        name: "Railways",
        text: hidden,
        skills: [],
        useInCvs: false,
        losing: [String(cv)],
      }),
    );
  return { cv, role, exclude };
}

export async function waiting(language: "en" | "ar" | "ar-EG" = "en") {
  const folder = testFolder("cv-approval");
  const workspace = openWorkspace(folder);
  const { cv, role, exclude } = await profile(workspace, language);
  const messages = createInstance();
  await messages.init({
    resources: { en: { app: en }, ar: { app: ar } },
    lng: languageOfTag(language) ?? language,
    defaultNS: "app",
  });
  const application = await workspace(
    addApplication({
      sourceUrl: "https://jobs.example.com/maps",
      company: null,
      roleTitle: null,
      location: null,
      status: "in_progress",
    }),
  );
  await workspace(
    recordJob(folder, application, {
      company: "Sample Maps",
      role: "Cartographer",
      description: "Draw maps.",
      language: "en",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  await workspace(proposeCv(run, { cv, reasons: ["Maps"], fit: { strengths: [], gaps: [] } }));
  await workspace(chooseCv(application, cv, "en"));
  await workspace(keepTailoring(run, []));
  await workspace(endRun(run, "ended"));
  return { folder, workspace, application, messages, cv, role, exclude };
}
