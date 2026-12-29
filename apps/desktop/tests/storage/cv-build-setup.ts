// A CV built with the agent on a fresh workspace with real SQLite and a scripted AI, for its tests.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { type FakeCall, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { type BuildDraft, BuildDraftSchema } from "../../src/main/cv-build-draft.ts";
import { cvBuild } from "../../src/main/cv-build.ts";
import { draftsOf } from "../../src/main/cv-drafts.ts";
import { GivenDraftSchema } from "../../src/main/cv-given-draft.ts";
import { importFlow } from "../../src/main/cv-import-flow.ts";
import { keptImport } from "../../src/main/cv-import-kept.ts";
import type { OwnPage } from "../../src/main/cv-own-page.ts";
import { runAgent, shownAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { ImportState } from "../../src/shared/import-state.ts";
import { tempFolder } from "../temp-folder.ts";

export const SITE = "people.example.com";
export const ADDRESS = `https://${SITE}/in/rana-example/`;
const TEXT = [
  "Rana Example",
  "Support engineer at Orchard Lane, 2021 to now",
  "rana@example.com",
].join("\n");

export const NO_CONTACT = { fullName: null, email: null, phone: null, location: null, links: [] };
export const propose = (
  file: string,
  given: { cv?: object; entries: readonly object[] },
): FakeCall => ({
  name: "ac_profile_import_propose",
  arguments: {
    cvs: [
      {
        file,
        language: "en",
        name: "Support",
        title: "Support engineer",
        summary: "",
        contact: { ...NO_CONTACT, fullName: "Rana Example", email: "rana@example.com" },
        entryIds: [],
        ...given.cv,
      },
    ],
    entries: given.entries,
  },
});
export const ROLE = {
  id: "orchard",
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2021",
  endDate: null,
  bullets: ["Saved the company."],
  skills: [],
  files: [SITE],
} as const;
export const FROM_PAGE = [propose(SITE, { entries: [ROLE] })];
export const DID = {
  question: "What did you do at Orchard Lane?",
  why: "This job has no lines yet.",
};
export const asksFor = (...questions: readonly object[]) => [
  { name: "ac_cv_ask", arguments: { questions } },
];

const failed = (error: unknown) => {
  throw error;
};
/** The page the person has open, which says `text`. */
export const pageOf = (text = TEXT): OwnPage => ({
  address: ADDRESS,
  title: "Rana Example",
  agentAtWork: false,
  asksSignIn: () => Promise.resolve(false),
  read: () => Promise.resolve({ address: ADDRESS, title: "Rana Example", text, cut: false }),
});

interface Scene {
  /** What each turn calls, in order, or the harness of all of them. */
  readonly turns?: readonly (readonly FakeCall[])[];
  readonly harness?: () => Harness<unknown>;
  readonly page?: OwnPage;
  /** Runs what the import does on the workspace, which a test holds or fails. */
  readonly through?: (workspace: Workspace) => Workspace;
}

/** The settings of `folder`, and turns that make the calls of `scene`, with what each was told. */
function agentsIn(folder: string, workspace: Workspace, { turns = [], harness }: Scene) {
  const told: string[] = [];
  const settings = settingsKeeper(join(folder, "settings.json"), {
    language: "en",
    appearance: "system",
  });
  let turn = 0;
  const scripted = () =>
    fakeHarness(turns[turn++] ?? [], {}, (task) => {
      told.push(task);
      return Promise.resolve();
    });
  const options = {
    harness: harness ?? scripted,
    runs: folder,
    agentOf: () => runAgent(folder, settings.current(), undefined),
    settings: settings.current,
    recipientRevision: settings.recipientRevision,
    workspace,
  };
  return { settings, options, told };
}

/** The app's part of building a CV in `folder`. */
export async function appIn(folder: string, scene: Scene = {}) {
  const { page = pageOf() } = scene;
  const plain = openWorkspace(join(folder, "workspace"));
  const workspace = scene.through?.(plain) ?? plain;
  const { settings, options, told } = agentsIn(folder, workspace, scene);
  const heard: unknown[] = [];
  const notes = (error: unknown) => heard.push(error);
  const drafts = {
    import: draftsOf({ workspace, part: "import", schema: GivenDraftSchema, failed: notes }),
    build: draftsOf<BuildDraft>({
      workspace,
      part: "build",
      schema: BuildDraftSchema,
      failed: notes,
    }),
  };
  const kept = keptImport({
    flow: importFlow({
      ...options,
      folder: join(folder, "workspace"),
      givenSent: () => build.sent(),
    }),
    atWork: () => Promise.resolve(true),
    changed: () => undefined,
    draft: drafts.import,
    built: (cvs, unsaid) => build.saved(cvs, unsaid),
  });
  const build = cvBuild({
    ...options,
    imports: kept,
    page: () => page,
    words: { answers: "Your answers", questionOf: ({ about, question }) => question ?? about },
    changed: () => undefined,
    keep: drafts.build.keep,
    failed,
  });
  settings.onSaved(build.settingsSaved);
  const before = { import: await drafts.import.load(), build: await drafts.build.load() };
  if (before.import) await kept.restore(before.import);
  if (before.build) build.restore(before.build);
  return {
    kept,
    build,
    /** The workspace itself, whatever the scene does to what the app runs on it. */
    workspace: plain,
    told,
    heard,
    use: settings.edit,
    agent: () => shownAgent(options.agentOf()),
    closes: () => Promise.all([drafts.import.settled(), drafts.build.settled()]),
  };
}

export type App = Awaited<ReturnType<typeof appIn>>;
export const newFolder = () => tempFolder("cv-build");
export const stepOf = async ({ build }: App) => (await build.get(null)).step;
export const turnOver = () => new Promise((next) => setImmediate(next));

/** Waits until the import's run has ended. */
export async function ranOut({ kept }: App): Promise<void> {
  while (["reading", "building"].includes(kept.status() ?? "")) await turnOver();
}

/** The review the import's run ended with. */
export async function reviewOf(
  app: App,
): Promise<Extract<ImportState["phase"], { kind: "review" }>> {
  await ranOut(app);
  const { phase } = await app.kept.open(null);
  assert.equal(phase.kind, "review");
  if (phase.kind !== "review") throw new Error("No review");
  return phase;
}

const TO = { provider: "codex", model: null } as const;
/** Has the person's own page read, after the card's yes. */
export async function readsPart(app: App) {
  assert.ok(app.build.start({ start: "page", from: 7 }));
  assert.equal((await app.build.read({ agreed: null })).kind, "ask");
  assert.equal((await app.build.read({ agreed: { address: ADDRESS, to: TO } })).kind, "read");
}

/** Reads the person's page and has it sorted. */
export async function readsPage(app: App) {
  await readsPart(app);
  assert.equal(app.build.send(app.agent()), "sent");
}

export const PAGE_SAVE = {
  cvs: [{ file: SITE, name: "Support", title: "Support engineer" }],
  contact: { fullName: "Rana Example", email: "rana@example.com" },
  keep: ["orchard"],
};
/** A CV saved from the page, which the agent can now ask about. */
export async function savesPage(app: App) {
  await readsPage(app);
  await reviewOf(app);
  const saved = await app.kept.save(PAGE_SAVE);
  assert.ok(saved.kind === "saved" && saved.build === true);
}
