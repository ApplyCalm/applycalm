// The two versions of one CV side by side (docs/T3_FEATURES.md, row 36): reads them for the page to
// compare, and keeps the one the person chose, as they read it.
import { bringBackOf, BringBackRefused } from "@applycalm/core/bring-back";
import type { CvVersion as MadeVersion } from "@applycalm/core/compare-cvs";
import { bothMade, keepVersion, type TwoMade, VersionsChanged } from "@applycalm/core/keep-version";
import { keptOff } from "@applycalm/core/page-waits";
import { runsOf } from "@applycalm/core/runs";
import { tailorings } from "@applycalm/core/tailor";
import { Effect } from "effect";
import type { i18n } from "i18next";
import { proposalOf } from "../shared/cv-ask.ts";
import type { CvPair, CvVersion, KeepCvAnswer, KeepCvAsk } from "../shared/two-models.ts";
import { waitingCard } from "./cv-approval.ts";
import { savedCard } from "./cv-saved.ts";
import type { JobServices } from "./job-ipc.ts";

type Services = Pick<JobServices, "workspace" | "changed"> & {
  readonly files: Pick<JobServices["files"], "folder" | "messages">;
  readonly runs: Pick<JobServices["runs"], "goingOn" | "working">;
};

const busyIn =
  ({ runs }: Services) =>
  (id: number) =>
    runs.goingOn(id) || runs.working(id);

/** The changes of a version that waits as the CV and the profile are now, or null for no card. */
const waitingOf = ({ cv }: MadeVersion, messages: i18n) => waitingCard(cv.cv, cv.patches, messages);

/** Tells a version from any other of its application, or null while it can't be shown. */
const revisionOf = (made: MadeVersion, messages: i18n) =>
  made.approval === undefined
    ? Effect.map(waitingOf(made, messages), (card) => card?.revision ?? null)
    : Effect.succeed(`approved ${made.approval.at}`);

/** The card of a version and its revision. An approved one stays as it was approved. */
async function shownCard({ workspace, files }: Services, made: MadeVersion) {
  const { approval, member } = made;
  if (approval === undefined) {
    const waiting = await workspace(waitingOf(made, files.messages));
    if (waiting === null) return undefined;
    const { revision, ...card } = waiting;
    const [last] = await workspace(tailorings(member.id));
    const off = keptOff(last?.event);
    return { card, revision, ...(off === undefined ? {} : { off }) };
  }
  const card = await savedCard(workspace, files.folder, member.id);
  const revision = await workspace(revisionOf(made, files.messages));
  if (card === null || revision === null) return undefined;
  return { card, revision, kept: approval.kept };
}

async function versionOf(services: Services, made: MadeVersion): Promise<CvVersion | undefined> {
  const shown = await shownCard(services, made);
  if (shown === undefined) return undefined;
  const { member, agent } = made;
  const runs = await services.workspace(runsOf(member.id));
  return {
    id: String(member.id),
    name: member.name ?? member.role,
    agent,
    proposal: proposalOf(runs.flatMap(({ events }) => events)),
    ...shown,
  };
}

/** The two versions to compare from application `id`, or null while there are no two. */
export async function cvPair(services: Services, id: number): Promise<CvPair> {
  const { workspace } = services;
  const two = await workspace(bothMade(id));
  if (two === undefined) return null;
  const first = await versionOf(services, two.first);
  const fork = await versionOf(services, two.fork);
  if (first === undefined || fork === undefined) return null;
  const back = await workspace(bringBackOf(two.fork.member.id));
  const refused = back && (busyIn(services)(two.first.member.id) ? "working" : back.refused);
  return { first, fork, ...(refused === undefined ? {} : { refused }) };
}

/** Keeps the version the person chose, or none once either is another than the page showed. */
export async function keepCv(
  services: Services,
  { application, kept, revisions, off }: KeepCvAsk,
): Promise<KeepCvAnswer> {
  const { workspace, changed, files } = services;
  const asked = Number(application);
  const two = await workspace(bothMade(asked));
  if (two === undefined) return "changed";
  const [first, fork] = [two.first.member.id, two.fork.member.id];
  if (kept === "fork" && busyIn(services)(first)) return "refused";
  const asRead = (now: TwoMade) =>
    Effect.gen(function* () {
      const own = yield* revisionOf(now.first, files.messages);
      return (
        own === revisions.first && (yield* revisionOf(now.fork, files.messages)) === revisions.fork
      );
    });
  try {
    // By the application that asked, as the first one can stand in another pair too.
    await workspace(keepVersion(asked, { which: kept, off }, asRead));
    return "kept";
  } catch (error) {
    if (error instanceof VersionsChanged) return "changed";
    if (error instanceof BringBackRefused) return "refused";
    throw error;
  } finally {
    changed(first);
    changed(fork);
  }
}
