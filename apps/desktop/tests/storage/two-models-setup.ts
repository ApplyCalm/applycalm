// What the tests of "Tailor with two models" in the app share: an application whose CV card waits,
// what the page's press reaches, and the turn in which a model makes its version. Made-up data only.
import assert from "node:assert/strict";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { addApplication, listApplications, recordJob } from "@applycalm/core/applications";
import { proposeCv } from "@applycalm/core/fit";
import type { KeptPatch } from "@applycalm/core/run-events";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import type { HelperModel } from "../../src/main/helper-targets.ts";
import type { PickServices } from "../../src/main/job-agent.ts";
import { type HarnessId, runAgent } from "../../src/main/run-agent.ts";
import { tailorTwo } from "../../src/main/two-models.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import type { TwoModelsAsk } from "../../src/shared/two-models.ts";
import { addSupportCv, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const SETTINGS: Settings = { language: "en", appearance: "light", codexModel: "gpt-made-up" };
export const OWN = { account: null, model: null, effort: null, serviceTier: null };
export const FIRST: Agent = { ...OWN, model: "gpt-made-up" };
export const SECOND: Agent = { ...OWN, cli: "claude", model: "claude/sample", effort: "high" };
export const SITE = { address: ORCHARD, board: false };
export const holds = (still: boolean) => Object.assign(() => still, { unsent: () => true });
export const now = holds(true);

/** What each provider lists, as the picker shows it. */
const LISTED: Partial<Record<HarnessId, readonly HelperModel[]>> = {
  codex: [
    { id: "gpt-made-up", efforts: ["low", "high"], own: true },
    { id: "gpt-other", efforts: ["low", "high"] },
  ],
  claude: [{ id: "claude/sample", efforts: ["low", "high"] }],
  opencode: [{ id: "openai/gpt-made-up", efforts: [] }],
  pi: [{ id: "openai/gpt-made-up", efforts: ["low"] }],
};

interface Given {
  /** Another application is at work. */
  readonly full?: boolean;
  /** The website another application is at work on. */
  readonly inUse?: string | undefined;
  readonly settings?: Partial<Settings>;
  /** What the app read of the providers' lists by now, which is nothing right after it opened. */
  readonly read?: Partial<PickServices>;
  /** What a provider lists once it is asked. */
  readonly lists?: (provider: HarnessId, account: string | null) => Promise<readonly HelperModel[]>;
}

/** An application whose job and site are settled, so its CV is due, and what the app did. */
export async function dueCv(name: string, given: Given = {}) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const row = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const id = await workspace(addApplication({ ...row, status: "in_progress" }));
  await workspace(recordJob(folder, id, JOB));
  await confirm(workspace, id, ORCHARD);
  const cv = await addSupportCv(workspace);
  const messages = createInstance();
  await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });
  const told: number[] = [];
  const started: number[] = [];
  const working = new Set<number>();
  const settings = { ...SETTINGS, ...given.settings };
  const services = {
    workspace,
    settings: () => settings,
    agentOf: (picked: AgentChoice | undefined) => runAgent(folder, settings, picked),
    piLevels: () => undefined,
    cliListed: () => false,
    cliLevels: () => undefined,
    directModels: new Map(),
    ...given.read,
    offered: given.lists ?? (async (provider: HarnessId) => LISTED[provider] ?? []),
    changed: (one: number) => void told.push(one),
    copies: workspace,
    files: { workspace, folder, messages },
    runs: {
      goingOn: () => false,
      working: (one: number) => working.has(one),
      stillCurrent: () => now,
      line: {
        full: (_: number, site?: string) =>
          given.full === true || (site !== undefined && site === given.inUse),
      },
    },
  };
  const ask: TwoModelsAsk = {
    application: String(id),
    cv: String(cv),
    language: "en",
    site: SITE,
    first: FIRST,
    second: SECOND,
  };
  const press = (change: Partial<TwoModelsAsk> = {}, current = now) =>
    tailorTwo(services, { ...ask, ...change }, current, (one) => void started.push(one));
  const proposes = (run: number) =>
    workspace(
      proposeCv(run, { cv, reasons: ["It shows support"], fit: { strengths: [], gaps: [] } }),
    );
  const others = async () => (await workspace(listApplications)).filter((one) => one.id !== id);
  return { workspace, folder, services, id, cv, told, started, working, press, proposes, others };
}

/** The same once its CV card waits on the person. */
export async function offered(name: string, given: Given = {}) {
  const at = await dueCv(name, given);
  const run = await at.workspace(startRun(at.id, "codex"));
  await at.proposes(run);
  await at.workspace(endRun(run, "ended"));
  return at;
}

export type Offered = Awaited<ReturnType<typeof offered>>;

/** The turn in which `model` proposes the summary `text` for `application`. */
export async function tailors(
  { workspace }: Pick<Offered, "workspace">,
  application: number,
  model: string,
  text: string,
) {
  const patches: KeptPatch[] = [{ kind: "replace_summary", text, cites: [1] }];
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, { kind: "agentUsed", ...OWN, accountName: null, model }));
  await workspace(keepTailoring(run, patches));
  await workspace(endRun(run, "ended"));
}

/** The copy the press made. */
export const made = async (at: Pick<Offered, "others">) => {
  const [fork] = await at.others();
  assert.ok(fork);
  return fork.id;
};
