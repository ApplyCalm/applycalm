// What the tests of an organisation's settings file share (docs/MANAGED_POLICY.md).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PLAYBOOKS = join(import.meta.dirname, "../../../../playbooks");

/** The playbook `id` as an organisation names it once it reviewed the text this build ships. */
export const reviewed = (id: string) => ({
  id,
  sha256: createHash("sha256")
    .update(readFileSync(join(PLAYBOOKS, `${id}.md`)))
    .digest("hex"),
});
