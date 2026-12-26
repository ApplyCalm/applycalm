// Made-up counts for the preview's Usage page: ninety days of work up to now, the same each time,
// with every way a tool tells of its use.
import type { AccountLimits } from "../../../shared/limits.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { Usage, UsageRow } from "../../../shared/usage.ts";
import type { UsageActions } from "../../settings/usage/use-usage.ts";
import { CLAUDE_WORK } from "./setups.ts";

const HOUR = 3_600_000;
const HOURS = 24 * 90;

export const CODEX_WORK: CodexAccount = {
  id: "work",
  name: "Work",
  home: "/Users/maya/codex-work",
};

type Told = Pick<UsageRow, "provider" | "account" | "model" | "ownKey"> &
  Partial<Pick<UsageRow, "credits" | "costUsd">> & {
    readonly tokens: readonly [number, number, number | null, number, number | null] | null;
  };

const TOLD: readonly Told[] = [
  {
    provider: "codex",
    account: null,
    model: "gpt-6.2-codex",
    ownKey: false,
    tokens: [18_200, 164_000, null, 5400, 2900],
  },
  {
    provider: "claude",
    account: null,
    model: "claude-sonnet-5-6",
    ownKey: false,
    costUsd: 0.31,
    tokens: [9100, 221_000, 24_500, 7200, null],
  },
  {
    provider: "codex",
    account: "work",
    model: "gpt-6.2-codex",
    ownKey: true,
    tokens: [14_000, 96_000, null, 4100, 1800],
  },
  { provider: "kiro", account: null, model: "auto", ownKey: false, credits: 3, tokens: null },
  {
    provider: "pi",
    account: null,
    model: "mistral-large-latest",
    ownKey: true,
    costUsd: 0.12,
    tokens: [31_000, 40_000, 0, 3600, 0],
  },
  { provider: "antigravity", account: null, model: "", ownKey: false, tokens: null },
  {
    provider: "opencode",
    account: null,
    model: "anthropic/claude-haiku-5-5",
    ownKey: true,
    tokens: [22_000, 61_000, 8000, 4800, 900],
  },
  {
    provider: "claude",
    account: CLAUDE_WORK,
    model: "claude-sonnet-5-6",
    ownKey: true,
    costUsd: 0.18,
    tokens: [6200, 118_000, 9400, 3900, null],
  },
];

/** The turn of the hour `back` hours ago, or none in an hour nobody worked. */
function turnOf(back: number, now: number): readonly UsageRow[] {
  const told = TOLD[(back * 5 + Math.floor(back / 24)) % TOLD.length];
  if (told === undefined || (back * 7) % 11 > 2 + (Math.floor(back / 24) % 3)) return [];
  const { tokens, credits = null, costUsd = null, ...of } = told;
  const size = 0.4 + ((back * 13) % 17) / 10;
  const sized = (value: number | null | undefined) =>
    value === null || value === undefined ? null : Math.round(value * size);
  const reading = back % 41 === 0;
  return [
    {
      ...of,
      turn: `made-up-${back}`,
      at: new Date(now - back * HOUR).toISOString(),
      work: reading ? "cv" : "application",
      application: reading || back % 29 === 0 ? null : 1 + (Math.floor(back / 9) % 4),
      input: sized(tokens?.[0]),
      cacheRead: sized(tokens?.[1]),
      cacheWrite: sized(tokens?.[2]),
      output: sized(tokens?.[3]),
      reasoning: sized(tokens?.[4]),
      costUsd: costUsd === null ? null : costUsd * size,
      credits: sized(credits),
    },
  ];
}

const APPLICATIONS: Usage["applications"] = [
  {
    id: 1,
    company: "Kestrel Maps",
    role: "Front-end Engineer",
    status: "inProgress",
    agentMs: 1_460_000,
  },
  { id: 2, company: "Waha", role: "مهندسة واجهات", status: "applied", agentMs: 980_000 },
  { id: 3, company: "Fernbrook", role: "Web Developer", status: "ready", agentMs: 655_000 },
  { id: 4, company: null, role: null, status: "archived", agentMs: 1_215_000 },
];

const limitsAt = (now: number): readonly AccountLimits[] => {
  const heardAgo = (hours: number) => new Date(now - hours * HOUR).toISOString();
  const heardAt = heardAgo(1 / 4);
  const resetsAt = (hours: number) => new Date(now + hours * HOUR).toISOString();
  return [
    {
      provider: "codex",
      account: null,
      windows: [
        { minutes: 300, usedPercent: 72, resetsAt: resetsAt(3), heardAt },
        { minutes: 10_080, usedPercent: 38, resetsAt: resetsAt(80), heardAt: heardAgo(5) },
      ],
    },
    {
      provider: "claude",
      account: null,
      windows: [
        { minutes: 300, usedPercent: 21, resetsAt: resetsAt(2), heardAt },
        { minutes: 10_080, usedPercent: 100, resetsAt: resetsAt(30), heardAt },
      ],
    },
    {
      provider: "claude",
      account: CLAUDE_WORK,
      windows: [{ minutes: 300, usedPercent: 64, resetsAt: resetsAt(4), heardAt }],
    },
  ];
};

const done = () => Promise.resolve();

/** The calls of the Usage page in the preview. A change is taken and saves nothing. */
const madeUpUsage = (first: boolean): UsageActions => ({
  getUsage: (from) => {
    const now = Date.now();
    const turns = first ? [] : Array.from({ length: HOURS }, (_, back) => turnOf(back, now)).flat();
    return Promise.resolve({
      rows: turns.filter(({ at }) => Date.parse(at) >= from),
      applications: APPLICATIONS,
      prices: first
        ? []
        : [
            {
              provider: "codex",
              account: null,
              model: "gpt-6.2-codex",
              input: 1.25,
              cacheRead: 0.125,
              cacheWrite: 1.25,
              output: 10,
            },
            {
              provider: "codex",
              account: "work",
              model: "gpt-6.2-codex",
              input: 1,
              cacheRead: 0.1,
              cacheWrite: 1,
              output: 8,
            },
          ],
      keptDays: 92,
    });
  },
  getLimits: () => Promise.resolve(first ? [] : limitsAt(Date.now())),
  keepUsageFor: done,
  clearUsage: done,
  setUsagePrice: done,
  dropUsagePrice: done,
  onUsageChanged: () => () => undefined,
  onLimitsChanged: () => () => undefined,
});

const MADE_UP = madeUpUsage(false);
const NONE = madeUpUsage(true);
const FAILED: UsageActions = {
  ...MADE_UP,
  getUsage: () => Promise.reject(new Error("The made-up counts cannot be read.")),
};

/** The calls for a preview's address: a first run has no counts, and under failed/ none are read. */
export function usageAt(route: string, first: boolean): UsageActions {
  if (first) return NONE;
  return route.endsWith("/usage/failed") ? FAILED : MADE_UP;
}
