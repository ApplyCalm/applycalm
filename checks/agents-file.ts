import type { Finding } from "./lib.ts";

const inlineCode = /`([^`\n]+)`/g;
const fileName = /^[\w.@/-]+\.(md|ts|tsx|json|jsonc|toml|txt|yml|yaml)$/;
const folderName = /^(?:[\w.@-]+\/)+$/;
const scriptCommand = /^bun run ([\w:-]+)$/;

/** Every path and every `bun run` command that AGENTS.md names must exist. */
export function findAgentsFileFaults(
  text: string,
  files: readonly string[],
  scripts: readonly string[],
): Finding[] {
  const findings: Finding[] = [];
  for (const match of text.matchAll(inlineCode)) {
    const code = match[1] ?? "";
    const script = scriptCommand.exec(code)?.[1];
    if (script && !scripts.includes(script)) {
      findings.push({
        check: "agents-file",
        file: "AGENTS.md",
        message: `It names the command \`${code}\`, and package.json has no script "${script}".`,
        fix: "Correct the command in AGENTS.md, or add the script to package.json.",
      });
    }
    const missingFolder = folderName.test(code) && !files.some((file) => file.startsWith(code));
    if (missingFolder || (fileName.test(code) && !files.includes(code))) {
      findings.push({
        check: "agents-file",
        file: "AGENTS.md",
        message: `It names the ${missingFolder ? "folder" : "file"} \`${code}\`, which does not exist.`,
        fix: "Correct the path in AGENTS.md, or remove the sentence that names it.",
      });
    }
  }
  return findings;
}
