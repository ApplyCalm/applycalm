// An application whose proposed CV changes wait on the person, as the app keeps them, and the
// comments they send on them, for the tests of Send comments and of the turn that answers it.
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import { bound, type Patch } from "@applycalm/resume-engine/patches";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import { toApprove } from "../../src/main/cv-approval.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
export const link = "https://jobs.example.com/maps";
export const [first, second] = ["Drew street maps", "Measured distances"];
export const SUMMARY = "Cartographer who draws the street maps of a whole city.";

/** An application whose job the agent read, with a CV of one entry to tailor. */
async function chosen(folder: string, workspace: Workspace) {
  const application = await workspace(
    addApplication({
      sourceUrl: link,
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
  const entry = await workspace(
    addEntry({
      type: "role",
      org: "Sample Geo",
      title: "Cartographer",
      startDate: null,
      endDate: null,
      bullets: [first, second],
      skills: [],
      useInCvs: true,
      roleId: null,
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Maps",
      language: "en",
      title: "Cartographer",
      summary: "Draws maps.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  return { application, entry, cv };
}

/** An application whose three proposed changes wait on the person, as the app keeps them. */
export async function waiting() {
  const folder = testFolder("cv-ask");
  const workspace = openWorkspace(folder);
  const messages = createInstance();
  await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });
  const { application, entry, cv } = await chosen(folder, workspace);
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  await workspace(proposeCv(run, { cv, reasons: ["Maps"], fit: { strengths: [], gaps: [] } }));
  await workspace(chooseCv(application, cv, "en"));
  const patches: Patch[] = [
    { kind: "replace_summary", text: SUMMARY, cites: [entry] },
    { kind: "rewrite_bullet", entry, bullet: 0, text: "Drew city maps", cites: [entry] },
    { kind: "remove_bullet", entry, bullet: 1, cites: [entry] },
  ];
  const shown = {
    summary: "Draws maps.",
    skills: [],
    entries: [{ id: entry, bullets: [first, second] }],
  };
  const kept = bound(shown, patches);
  await workspace(keepTailoring(run, kept));
  await workspace(endRun(run, "ended"));
  const files = { folder, workspace, messages, faces: async () => [] };
  const { revision } = await workspace(toApprove(application, [], messages));
  const ask = {
    application: String(application),
    revision,
    comments: [
      { index: 0, text: "Shorter" },
      { index: 1, text: "Name the city.\nIt was Porto." },
    ],
    dropped: [2],
  };
  return { folder, workspace, application, entry, patches, kept, files, ask };
}
