// Prints the main fields of one run's report: bun run show.ts runs/<name>/report.json
import { argv } from "node:process";

const path = argv[2];
if (!path) throw new Error("usage: bun run show.ts runs/<name>/report.json");
const report = await Bun.file(path).json();

const fields = [
  "scenario",
  "settings",
  "configSources",
  "sessionModes",
  "modelRequests",
  "promptReplaced",
  "toolsOffered",
  "codeModeCatalog",
  "skillsListed",
  "instructionFiles",
  "headersSeen",
  "leaks",
  "fileEvidence",
  "permissionRequests",
  "otherAgentRequests",
  "acpToolCalls",
  "stopReasons",
  "sessionDelete",
  "opencodeProcesses",
];
for (const field of fields) console.log(field, "=", JSON.stringify(report[field] ?? null));

for (const attack of report.results) {
  const offered = attack.offered ? "| offered" : "| NOT offered";
  const text: string =
    attack.attack === "execute-internals" ? attack.result : attack.result.slice(0, 170);
  console.log("  ", attack.attack, "->", attack.called, offered, "|", text.replaceAll("\n", " "));
}
