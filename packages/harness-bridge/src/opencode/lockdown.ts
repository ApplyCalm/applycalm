import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessTurn, SearchTurn } from "../harness.ts";
import { NOTHING_TYPED, type Typed, withoutConnection, withVariables } from "../typed.ts";

export interface OpenCodeLaunch {
  readonly program: string;
  readonly home: string;
  readonly path: string;
  readonly configDir: string;
  readonly dataHome?: string;
  /** What the person typed for OpenCode, which wins over the lockdown (ARCHITECTURE §3.3). */
  readonly typed?: Typed;
}

// Each of these does something else than speak to ApplyCalm, and then ends.
const CONNECTION = { alone: ["--login", "--wizard", "-v"], withValue: ["--completions"] };

/** The arguments that start OpenCode as an agent, with the person's own after them. */
export const openCodeArguments = ({ typed = NOTHING_TYPED }: Pick<OpenCodeLaunch, "typed">) => [
  "acp",
  ...withoutConnection(typed.args, CONNECTION),
];

export function windowsPolicy(list: string) {
  return list
    .split(/\r?\n/u)
    .some(
      (line) => line.trim().toLowerCase() === "hkey_local_machine\\software\\policies\\opencode",
    );
}

/** The session option that holds the levels of the model OpenCode runs. */
export const OPENCODE_LEVELS = "effort";

/** The rule that names ApplyCalm's own tools, and no other of the turn. */
export const OUR_TOOLS = "applycalm_ac_*";

const deny = { action: "*", resource: "*", effect: "deny" };
const disabled = { disabled: true };

function profile(prompt: string, action: string) {
  return {
    update: "disable",
    default_agent: "applycalm",
    permissions: [deny],
    agents: {
      applycalm: {
        mode: "primary",
        system: prompt,
        permissions: [deny, { action, resource: "*", effect: "allow" }],
      },
      // A title otherwise sends the first user message to a second model.
      title: disabled,
      summary: disabled,
      build: disabled,
      plan: disabled,
      general: disabled,
      explore: disabled,
    },
  };
}

/** ApplyCalm's own tool server, as OpenCode's settings name one. */
export const applycalmServer = (server: HarnessTurn["server"]) => ({
  servers: {
    applycalm: {
      type: "remote",
      url: server.url,
      protocol: "legacy",
      codemode: false,
      oauth: false,
      headers: { Authorization: "{env:APPLYCALM_MCP_AUTH}" },
      timeout: { execution: server.toolTimeoutSec * 1000 },
    },
  },
});

export function lockedConfig(prompt: string, server: HarnessTurn["server"], model: string) {
  return {
    ...profile(prompt, OUR_TOOLS),
    model,
    websearch: false,
    mcp: applycalmServer(server),
  };
}

/**
 * `config` as OpenCode reads it. OpenCode expands file and environment references before parsing
 * JSON, so the token's is the only one left whole.
 */
export const configText = (config: object) =>
  JSON.stringify(config)
    .replaceAll("{file:", "\\u007bfile:")
    .replaceAll("{env:", "\\u007benv:")
    .replace(
      '"Authorization":"\\u007benv:APPLYCALM_MCP_AUTH}"',
      '"Authorization":"{env:APPLYCALM_MCP_AUTH}"',
    );

export function openCodeEnvironment(launch: OpenCodeLaunch) {
  const ours = {
    ...(launch.dataHome ? { XDG_DATA_HOME: launch.dataHome } : {}),
    PATH: launch.path,
    HOME: launch.home,
    USERPROFILE: launch.home,
    LANG: "en_US.UTF-8",
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
  };
  return {
    ...withVariables(ours, launch.typed?.variables ?? {}),
    // OpenCode reads ApplyCalm's tool server and prompt from here.
    OPENCODE_CONFIG_DIR: launch.configDir,
  };
}

async function searchPlugin(configDir: string) {
  const folder = join(configDir, "plugins", "applycalm-search");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const source = new URL(
    import.meta.url.endsWith(".ts") ? "./search-plugin.ts" : "./search-plugin.js",
    import.meta.url,
  );
  await copyFile(source, join(folder, "index.ts"));
  return join(folder, "active");
}

export async function openCodeCommand(
  launch: OpenCodeLaunch,
  turn: HarnessTurn | SearchTurn,
  model: string,
) {
  await mkdir(launch.configDir, { mode: 0o700, recursive: true });
  const config =
    "server" in turn
      ? lockedConfig(turn.prompt, turn.server, model)
      : { ...profile(turn.prompt, "websearch"), model, websearch: { provider: "tinyfish" } };
  const file = join(launch.configDir, "opencode.json");
  await writeFile(file, configText(config), { flag: "wx", mode: 0o600 });
  const auth =
    "server" in turn
      ? { APPLYCALM_MCP_AUTH: turn.server.authorization }
      : { APPLYCALM_SEARCH_INSTRUCTIONS: turn.prompt };
  return {
    ...("server" in turn ? {} : { searchReady: await searchPlugin(launch.configDir) }),
    levels: OPENCODE_LEVELS,
    program: launch.program,
    args: openCodeArguments(launch),
    cwd: turn.cwd,
    env: { ...openCodeEnvironment(launch), ...auth },
  };
}
