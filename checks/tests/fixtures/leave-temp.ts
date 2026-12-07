// A test that leaves a temporary folder behind, and prints where it made it.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

console.log(mkdtempSync(join(tmpdir(), "applycalm-left-")));
