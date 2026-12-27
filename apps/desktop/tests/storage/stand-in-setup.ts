// What the tests of the fallback agent share: made-up agents, their settings and their limits.
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { type PickServices, withOffers } from "../../src/main/job-agent.ts";
import { agentUsed, choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import type { StandIns } from "../../src/main/stand-in.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "../main/tools-of.ts";

const HOUR = 3_600_000;
export const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
export const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
export const CLAUDE: Agent = { ...OWN, cli: "claude", model: "claude/opus", effort: "high" };
export const GROK: Agent = { ...OWN, cli: "grok", model: "grok/sample" };
export const WORK = { id: "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
export const CODEX: Settings = { language: "en", appearance: "light", codexAccounts: [WORK] };
export const WITH_CLAUDE: Settings = { ...CODEX, fallback: CLAUDE };
export const NAMED = { ...CLAUDE, accountName: null };

/** A run of `application` on `agent`, which ended at a limit that resets at `resetsAt`, or worked. */
export async function ran(
  workspace: Workspace,
  application: number,
  agent: Agent,
  resetsAt?: string,
) {
  const run = await workspace(startRun(application, "codex"));
  const as = runAgent("", CODEX, choiceOfShown(agent));
  await workspace(addRunEvent(run, agentUsed(as)));
  if (resetsAt === undefined) await workspace(endRun(run, "ended"));
  else await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }));
  return run;
}

const data = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-stand-in-")));
after(() => rmSync(data, { recursive: true, force: true }));
export const codexHome = join(data, "codex");
mkdirSync(codexHome);

/** What the agent menu lists: Claude Code's Opus, and Pi while the person has it in the menu. */
const LISTS = {
  piLevels: () => new Map([["openai/sample", ["low"]]]),
  cliListed: (model: string) => model === "claude/opus",
  cliLevels: () => ["low", "high"],
  directModels: new Map(),
} satisfies Partial<PickServices>;

export const servicesOf = (
  workspace: Workspace,
  settings: Settings,
  more: Partial<StandIns> = {},
): StandIns & ReturnType<typeof withOffers> =>
  withOffers({
    ...LISTS,
    workspace,
    settings: () => settings,
    agentOf: (pick) => runAgent("", settings, pick),
    heard: () => [],
    providers: {
      data,
      searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
      tools: toolsOf({ CODEX_HOME: codexHome }, () => settings),
    },
    ...more,
  });

/** A new application in no job search, with no agent picked on its page. */
export const NO_SEARCH = { search: null };

/** What an account told of a full limit, `ago` hours before now. */
export const full = (provider: "codex" | "claude", resetsAt: string, ago = 0, more: object = {}) =>
  [
    {
      provider,
      account: null,
      windows: [{ minutes: 300, usedPercent: 100, resetsAt, heardAt: inHours(-ago), ...more }],
    },
  ] as const;

export const heardOf =
  (provider: "codex" | "claude", ago = 0) =>
  () =>
    full(provider, inHours(2), ago);
