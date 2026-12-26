#!/usr/bin/env bun
// The test sends only after it has heard the last diagnostic.
import { closeSync, existsSync, writeSync } from "node:fs";

const here = process.cwd();
closeSync(0);
writeSync(2, "first" + "x".repeat(2000) + "last");
closeSync(2);
setInterval(() => {
  if (!existsSync(here)) process.exit(0);
}, 100);
