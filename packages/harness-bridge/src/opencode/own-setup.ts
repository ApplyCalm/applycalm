// How OpenCode starts in a turn with the person's own setup (ARCHITECTURE §3.3, "User override"):
// in their home, with their settings, and with ApplyCalm's tool server and prompt beside those. The
// owner reads every change to this file line by line (rule 28).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { acpAsks } from "../acp/asks.ts";
import type { AcpCommand } from "../acp/client.ts";
import { cliEnv } from "../cli/provider.ts";
import type { HarnessTurn } from "../harness.ts";
import { withVariables } from "../typed.ts";
import { openCodeCards } from "./asks.ts";
import {
  applycalmServer,
  configText,
  OPENCODE_LEVELS,
  openCodeArguments,
  OUR_TOOLS,
} from "./lockdown.ts";
import type { Installation } from "./probe.ts";

// The variables that say where the person keeps OpenCode's settings and data.
const PLACES = [
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME",
  "XDG_CACHE_HOME",
  "OPENCODE_CONFIG",
  "OPENCODE_CONFIG_DIR",
];

/** The settings that go over the person's own, which OpenCode reads last. */
const settingsOf = (prompt: string, server: HarnessTurn["server"]) => ({
  update: "disable",
  // A shared session puts the turn's words, and so the CV, on a public page.
  share: "disabled",
  // A timer of the person's belongs to their own OpenCode, and one set here would outlive the turn.
  automations: false,
  // One memory for all of a person's projects would keep what is in the CV. A path on another computer
  // of theirs, or a folder the agent moves to, is a place no card could show.
  experimental: { home_memory: false, machines: false },
  // A title sends the task to a second model.
  agents: { title: { disabled: true } },
  instructions: [prompt],
  permissions: [{ action: OUR_TOOLS, resource: "*", effect: "allow" }],
  mcp: applycalmServer(server),
});

// OpenCode reads `~` as the home its variables name. A typed flag wins over the settings above, so
// it can bring back the tool that moves the agent to another folder. The person can type each.
const placesIn = (cwd: string, env: Readonly<Record<string, string>>) => ({
  cwd,
  home:
    env["OPENCODE_TEST_HOME"] ?? env[process.platform === "win32" ? "USERPROFILE" : "HOME"] ?? "",
  moves: env["OPENCODE_FLAGS"] !== undefined,
});

/** The command of a turn, whose OpenCode asks the person where their own settings say so. */
export async function ownSetupCommand(
  setup: Installation,
  turn: HarnessTurn,
  model: string,
): Promise<AcpCommand> {
  const { home, path, dataHome, env = {}, typed } = setup;
  const prompt = join(turn.cwd, "prompt.md");
  await writeFile(prompt, turn.prompt, { flag: "wx", mode: 0o600 });
  const ours = {
    ...cliEnv(env, PLACES),
    ...(dataHome === undefined ? {} : { XDG_DATA_HOME: dataHome }),
    PATH: path,
    HOME: home,
    USERPROFILE: home,
    LANG: "en_US.UTF-8",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    // The run's folder is nobody's project, so a file the agent leaves there sets nothing.
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  };
  const theirs = withVariables(ours, typed?.variables ?? {});
  return {
    program: setup.program,
    args: openCodeArguments({ ...setup, configDir: turn.cwd }),
    cwd: turn.cwd,
    env: {
      ...theirs,
      OPENCODE_CONFIG_CONTENT: configText(settingsOf(prompt, turn.server)),
      APPLYCALM_MCP_AUTH: turn.server.authorization,
    },
    // The session starts with the agent the person uses, and ApplyCalm picks the model alone.
    select: [["model", model]],
    levels: OPENCODE_LEVELS,
    permits: acpAsks(turn.asks, openCodeCards(placesIn(turn.cwd, theirs))),
  };
}
