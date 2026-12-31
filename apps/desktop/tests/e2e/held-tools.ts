// A computer with all seven providers' tools, whose stand-ins answer when the test says so.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import type { ProviderId } from "../../src/shared/providers.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, providerRootOf, startApp, STEP_MS } from "./app.ts";
import { plant } from "./provider-steps.ts";
import type { Cues } from "./start-options.ts";

const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
export const EMAIL = "rana.haddad@example.com";

export type HeldTool = Exclude<ProviderId, "codex">;
export const COMMANDS: Record<HeldTool, string> = {
  claude: "claude",
  antigravity: "agy",
  grok: "grok",
  kiro: "kiro-cli",
  pi: "pi",
  opencode: "opencode",
};
/** What a tool is asked: its version, or its models and its account. */
type Asked = "version" | "models";

/**
 * Notes each thing the tool is asked, holds the answer while the test does, and gives up in the end
 * for a test that failed. A file can name another version, or say that the tool fails. Every
 * program has its whole path, as Pi gets a PATH with its own folder alone.
 */
const HELD = `case "$*" in *--version*) asked=version ;; *) asked=models ;; esac
echo x >> "$0.$asked.asked"
mine=$(/usr/bin/wc -l < "$0.$asked.asked")
turns=0
through=0
while [ -e "$0.$asked.hold" ] && [ $mine -gt $through ] && [ $turns -lt 1500 ]; do
  /bin/sleep 0.02
  turns=$((turns + 1))
  [ -e "$0.$asked.through" ] && { read -r through < "$0.$asked.through" || through=0; }
done
[ -e "$0.$asked.fails" ] && exit 1
[ $asked = version ] && [ -e "$0.version" ] && exec /bin/cat "$0.version"
exec "\${0%/*}/real/\${0##*/}" "$@"`;

/** All seven tools, whose Codex is signed in and shows its account's email. */
export function computer(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  const real = join(bin, "real");
  mkdirSync(real, { recursive: true });
  for (const tool of ["claude", "antigravity", "grok", "kiro"] as const)
    plantCli(real, tool, COMMANDS[tool]);
  plantPi(real);
  plantOpenCode(real);
  writeFileSync(join(real, "connected"), "");
  // One script for every tool, as macOS takes its time over each new program file.
  const script = join(real, "held-tool");
  plant(script, HELD);
  for (const command of Object.values(COMMANDS)) symlinkSync(script, join(bin, command));
  writeFileSync(join(bin, "grok.version"), "grok 1.0.1\n");
  const home = realpathSync(freshFolder(name + "-home"));
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "plain-model"), "");
  writeFileSync(join(home, "test-account"), JSON.stringify({ email: EMAIL, planType: "pro" }));
  return { folder, bin, real, home };
}

export type Computer = ReturnType<typeof computer>;

export const open = (
  { folder, home }: Computer,
  look: Pick<Settings, "language" | "appearance">,
  more: Pick<Settings, "cliModel" | "piModel" | "setup" | "tools"> = { cliModel: "claude/opus" },
  cues: Pick<Cues, "APPLYCALM_FAKE_HARNESS"> = {},
) =>
  startApp(
    folder,
    { ...look, codexPath, ownCodex: { showDetails: true }, ...more },
    { CODEX_HOME: home, OPENAI_API_KEY: "synthetic", ...cues },
  );

const cue = ({ bin }: Computer, tool: HeldTool, name: string) =>
  join(bin, `${COMMANDS[tool]}.${name}`);

/** The tool answers nothing it is asked of this kind, until `release`. */
export const hold = (made: Computer, tool: HeldTool, asked: Asked) =>
  writeFileSync(cue(made, tool, asked + ".hold"), "");
export const release = (made: Computer, tool: HeldTool, asked: Asked) =>
  unlinkSync(cue(made, tool, asked + ".hold"));
/** The tool answers what it was asked so far, and `hold` keeps what it is asked later. */
export const releaseSoFar = (made: Computer, tool: HeldTool, asked: Asked) =>
  writeFileSync(cue(made, tool, asked + ".through"), `${timesAsked(made, tool, asked)}\n`);
/** The tool ends with an error for what it is asked of this kind. */
export const fails = (made: Computer, tool: HeldTool, asked: Asked) =>
  writeFileSync(cue(made, tool, asked + ".fails"), "");
export const works = (made: Computer, tool: HeldTool, asked: Asked) =>
  unlinkSync(cue(made, tool, asked + ".fails"));
export const upgrade = (made: Computer, tool: HeldTool, version: string) =>
  writeFileSync(cue(made, tool, "version"), version + "\n");
export const remove = (made: Computer, tool: HeldTool) => rmSync(join(made.bin, COMMANDS[tool]));
/** The tool that `remove` took is there again, and says `version`. */
export function restore(made: Computer, tool: HeldTool, version: string) {
  upgrade(made, tool, version);
  symlinkSync(join(made.real, "held-tool"), join(made.bin, COMMANDS[tool]));
}
/** Another program file in the tool's place, which says `version`. */
export function replace(made: Computer, tool: HeldTool, version: string) {
  remove(made, tool);
  upgrade(made, tool, version);
  plant(join(made.bin, COMMANDS[tool]), HELD + "\n# Another program");
}

/** How often the tool was asked this. */
export function timesAsked(made: Computer, tool: HeldTool, asked: Asked) {
  const file = cue(made, tool, asked + ".asked");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").length : 0;
}

/** Codex answers no more reads, until `releaseCodex`. */
export const holdCodex = ({ home }: Computer) => writeFileSync(join(home, "before-read"), "");
export const releaseCodex = ({ home }: Computer) => unlinkSync(join(home, "before-read"));

/** Waits until `holds`, which it asks for again and again. */
export async function until(what: string, holds: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + STEP_MS;
  while (!(await holds())) {
    if (Date.now() > deadline) throw new Error("Never came: " + what);
    await setImmediate();
  }
}

/** The person comes back to the window from another program. */
export const comeBack = (page: Page) =>
  page.evaluate(() => void window.dispatchEvent(new Event("focus")));
