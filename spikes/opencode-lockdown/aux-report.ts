// Prints what an --aux run found: bun run aux-report.ts runs/<name>/report.json
import { argv } from "node:process";

const path = argv[2];
if (!path) throw new Error("usage: bun run aux-report.ts runs/<name>/report.json");
const report = await Bun.file(path).json();

console.log("markers:", report.fileEvidence.markers, "| leaks:", report.leaks);

for (const aux of report.auxResults ?? []) {
  const kinds: Record<string, number> = {};
  for (const request of aux.modelRequests) {
    const tools = request.tools?.length ? `[tools:${request.tools.join(",")}]` : "";
    const kind = `${request.kind}${tools}`;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
  }
  const prompt = JSON.stringify(aux.prompt).padEnd(40);
  const outcome = String(aux.outcome).slice(0, 60).padEnd(20);
  console.log(
    `  ${prompt} -> ${outcome} requests=${JSON.stringify(kinds)} p2markers=${aux.markersNow}`,
  );
  for (const request of aux.modelRequests.slice(0, 3)) {
    console.log("        sys:", String(request.system).replaceAll("\n", " ").slice(0, 90));
  }
}
