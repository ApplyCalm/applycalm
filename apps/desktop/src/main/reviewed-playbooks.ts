// Which of the playbooks the app ships the agent may read, once an organisation named the ones it
// reviewed (ARCHITECTURE §4.4, docs/MANAGED_POLICY.md). The rest of the app keeps the whole list.
import { readFile } from "node:fs/promises";
import { parsePlaybooks, type Playbook } from "@applycalm/harness-bridge/playbooks";
import type { GuidesShown } from "../shared/managed-policy.ts";
import type { ManagedPolicy } from "./managed-policy.ts";

type Reviewed = NonNullable<ManagedPolicy["playbooks"]>;

/** Every playbook changes its text and keeps its `version`, so only the text's hash tells. */
const isReviewed = (list: Reviewed, { id, sha256 }: Playbook): boolean =>
  list.some((one) => one.id === id && one.sha256 === sha256);

/** The playbooks of `shipped` the agent and the guard use: all of them where `policy` lists none. */
export function reviewedPlaybooks(
  policy: ManagedPolicy | undefined,
  shipped: readonly Playbook[],
): readonly Playbook[] {
  const list = policy?.playbooks;
  return list === undefined ? shipped : shipped.filter((playbook) => isReviewed(list, playbook));
}

/** The playbooks the build wrote into `file`, and those of them the agent and the guard may use. */
export async function playbooksFor(policy: ManagedPolicy | undefined, file: string) {
  const playbooks = parsePlaybooks(await readFile(file, "utf8"));
  return { playbooks, reviewed: reviewedPlaybooks(policy, playbooks) };
}

const names = (playbooks: readonly Playbook[]) =>
  playbooks.map(({ name }) => name).toSorted((a, b) => a.localeCompare(b, "en"));

/** What Settings says of each playbook, by its name, or null where `policy` lists none. */
export function guidesShown(
  { playbooks: list }: ManagedPolicy,
  shipped: readonly Playbook[],
): GuidesShown | null {
  if (list === undefined) return null;
  const left = shipped.filter((playbook) => !isReviewed(list, playbook));
  const isListed = ({ id }: Playbook) => list.some((one) => one.id === id);
  return {
    used: names(shipped.filter((playbook) => isReviewed(list, playbook))),
    changed: names(left.filter(isListed)),
    off: names(left.filter((playbook) => !isListed(playbook))),
  };
}
