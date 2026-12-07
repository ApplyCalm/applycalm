#!/usr/bin/env bun
// Stand-in Codex executable for process.test.ts: closes its input, marks that in the folder it runs
// in, and runs on until that folder is removed, so a test that fails cannot leave it running.
import { closeSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = process.cwd();
closeSync(0);
writeFileSync(join(here, "closed"), "");
setInterval(() => {
  if (!existsSync(here)) process.exit(0);
}, 100);
