// A test that leaves a temporary folder no one may remove a file from, and prints where it is.
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const locked = mkdtempSync(join(tmpdir(), "applycalm-locked-"));
writeFileSync(join(locked, "kept"), "");
chmodSync(locked, 0o500);
console.log(locked);
