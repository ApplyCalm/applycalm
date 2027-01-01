// Prepared packs for job-board-only applications (PRD Journey C1) and email drafts for email
// routes (PRD Journey C2). Each verifies workspace containment, rejects symlinks, stages a 0600
// temp file without following symlinks, and renames it into place as SQLite commits.
import { randomBytes } from "node:crypto";
import { constants, lstatSync, renameSync } from "node:fs";
import { lstat, open, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { cvFileShown } from "./approved-files.ts";
import { applicationFolder, storedRoute } from "./applications.ts";
import { JobNotRecorded } from "./fit.ts";
import { sinceCard } from "./page-waits.ts";
import { append, atWork, changeStatus, RunNotFound, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

// Keeps mailto: URIs safely under OS URL caps (notably Windows ShellExecute ~2083 chars).
export const MAILTO_MAX_LENGTH = 2000;

const LOCAL_CHARS = /^[A-Za-z0-9.!$'*+\-_]+$/;
const DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const PRIVATE_MODE = 0o600;
const NOFOLLOW_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);

/**
 * Linear-time printable-ASCII single email validator. Blocks whitespace, control characters,
 * bidi/invisible Unicode, URI delimiters (`?&#`), `%`, `/`, `:`, `=`, and address lists.
 */
function isValidEmail(value: string): boolean {
  if (value.length < 3 || value.length > 320) return false;
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local = "", domain = ""] = parts;
  if (local.length === 0 || local.length > 64 || !LOCAL_CHARS.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.length < 3 || domain.length > 253) return false;
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) => DOMAIN_LABEL.test(label));
}

function hasForbiddenLineControl(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const c0OrDel = code < 0x20 || code === 0x7f;
    const c1OrSep = (code >= 0x80 && code <= 0x9f) || code === 0x2028 || code === 0x2029;
    if (c0OrDel || c1OrSep) return true;
  }
  return false;
}

const isSingleLine = (value: string): boolean => !hasForbiddenLineControl(value);
const hasNoNullByte = (value: string): boolean => !value.includes("\0");

const text = (min: number, max: number) =>
  Schema.String.check(Schema.isMinLength(min), Schema.isMaxLength(max));

/** One drafted answer in a job-board prepared pack. */
export const PackAnswer = Schema.Struct({
  question: text(1, 300),
  answer: text(1, 4000),
});
export type PackAnswer = typeof PackAnswer.Type;

/** Input to `ac_pack_prepare`: drafted answers and a short note for the person. */
export const PackInput = Schema.Struct({
  answers: Schema.Array(PackAnswer).check(Schema.isMaxLength(20)),
  note: text(0, 1000),
});
export type PackInput = typeof PackInput.Type;

/** Input to `ac_email_draft`: printable-ASCII recipient email, single-line subject, and body. */
export const EmailDraftInput = Schema.Struct({
  to: text(3, 320).check(Schema.makeFilter(isValidEmail)),
  subject: text(1, 300).check(Schema.makeFilter(isSingleLine)),
  body: text(1, 8000).check(Schema.makeFilter(hasNoNullByte)),
});
export type EmailDraftInput = typeof EmailDraftInput.Type;

/** A prepared pack or email draft was requested for an application on a different route. */
export class WrongRoute extends Data.TaggedError("WrongRoute")<{
  readonly id: number;
  readonly expected: "board_only" | "email";
  readonly actual: string | null;
}> {}

/** The person has not approved the tailored CV yet, so no pack or email draft can reference it. */
export class CvNotApproved extends Data.TaggedError("CvNotApproved")<{ readonly id: number }> {}

/** A prepared pack or email draft was already recorded for this application. */
export class AlreadyPrepared extends Data.TaggedError("AlreadyPrepared")<{
  readonly id: number;
  readonly kind: "pack" | "emailDraft";
}> {}

/** The target JSON file escaped the workspace or pointed at a symbolic link. */
export class UnsafePath extends Data.TaggedError("UnsafePath")<{ readonly path: string }> {}

/** An email draft failed strict recipient or subject checks before opening `mailto:`. */
export class InvalidEmailDraft extends Data.TaggedError("InvalidEmailDraft")<{
  readonly reason: string;
}> {}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Verifies that `<workspace>/applications` and `dir` are real directories strictly inside
 * `workspace` (blocking Unix symlinks and cross-drive Windows paths) and that `fileName` is not a
 * symbolic link before writing.
 */
async function containedTargetPath(
  workspace: string,
  dir: string,
  fileName: "pack.json" | "email.json",
): Promise<string> {
  const workspaceRoot = await realpath(resolve(workspace));
  const appsPath = resolve(workspaceRoot, "applications");
  if ((await lstat(appsPath)).isSymbolicLink()) throw new UnsafePath({ path: appsPath });
  const appsRoot = await realpath(appsPath);
  if (!isInside(workspaceRoot, appsRoot)) throw new UnsafePath({ path: appsPath });
  const targetDir = await realpath(resolve(workspaceRoot, dir));
  if (!isInside(appsRoot, targetDir)) throw new UnsafePath({ path: dir });
  const targetFile = join(targetDir, fileName);
  try {
    const info = await lstat(targetFile);
    if (info.isSymbolicLink() || !info.isFile()) throw new UnsafePath({ path: targetFile });
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  return targetFile;
}

/** A new name beside `target` for a file that is written before it takes that place. */
export const stagedAt = (target: string): string =>
  `${target}.${randomBytes(8).toString("hex")}.tmp`;

/**
 * Whether `path`, from the workspace's folder on, is a pack or an email written that way. One stays
 * when it could neither take its place nor be removed. A download may have such a name too.
 */
export const isStaged = (path: string): boolean =>
  /^applications[/\\][^/\\]+[/\\](?:pack|email)\.json\.[0-9a-f]{16}\.tmp$/.test(path);

/** Writes `data` to a private 0600 temp file beside `target` using O_EXCL and O_NOFOLLOW. */
async function stagePrivateFile(target: string, data: string): Promise<string> {
  const temp = stagedAt(target);
  const handle = await open(temp, NOFOLLOW_FLAGS, PRIVATE_MODE);
  try {
    await handle.chmod(PRIVATE_MODE);
    await handle.writeFile(data, "utf8");
    await handle.sync();
  } catch (error) {
    await handle.close();
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  await handle.close();
  return temp;
}

/** Atomically replaces `target` with `staged`, refusing a link or a folder in its place. */
function commitStaged(staged: string, target: string): void {
  const info = lstatSync(target, { throwIfNoEntry: false });
  if (info !== undefined && !info.isFile()) throw new UnsafePath({ path: target });
  renameSync(staged, target);
}

/**
 * Runs `rows` and puts `staged` in the place of `target` as the last step of the same transaction,
 * so a file that cannot take its place keeps no row, and the agent can try again.
 */
const keepWithFile = <A, E, R>(staged: string, target: string, rows: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const putting = Effect.sync(() => commitStaged(staged, target));
    // A staged file that cannot go either must not hide why nothing was kept.
    const clearing = Effect.promise(() => unlink(staged).catch(() => undefined));
    yield* sql.withTransaction(Effect.andThen(rows, putting)).pipe(Effect.onError(() => clearing));
  });

const RunRoute = Schema.Struct({
  application: Schema.Int,
  route: Schema.NullOr(Schema.String),
});

const runApplicationRoute = (runId: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: RunRoute,
      execute: (key) => sql`
        SELECT a.id AS application, ${storedRoute(sql)} AS route
        FROM agent_runs r JOIN applications a ON a.id = r.application_id WHERE r.id = ${key}
      `,
    });
    const found = yield* find(runId);
    if (Option.isNone(found)) return yield* new RunNotFound({ id: runId });
    return found.value;
  });

const approvedCvFile = (application: number, kind: "pack" | "emailDraft") =>
  Effect.gen(function* () {
    // What was made for a CV before the one on the last card is over.
    const events = sinceCard(yield* runsOf(application));
    if (events.some((event) => event.kind === kind))
      return yield* new AlreadyPrepared({ id: application, kind });
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved") return yield* new CvNotApproved({ id: application });
    return cvFileShown(approved.file);
  });

const resolveSafeTarget = (workspace: string, dir: string, fileName: "pack.json" | "email.json") =>
  Effect.tryPromise({
    try: () => containedTargetPath(workspace, dir, fileName),
    catch: (error) => (error instanceof UnsafePath ? error : new UnsafePath({ path: dir })),
  });

/**
 * Validates and prepares a job-board pack for run `runId`: verifies `board_only` route, an
 * approved CV, no prior pack, and a safe non-symlink target path; stages the 0600 file,
 * then keeps the rows and `pack.json` in one step.
 */
export const preparePack = (workspace: string, runId: number, input: PackInput) =>
  Effect.gen(function* () {
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "board_only")
      return yield* new WrongRoute({ id: application, expected: "board_only", actual: route });
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const file = yield* approvedCvFile(application, "pack");
    const target = yield* resolveSafeTarget(workspace, dir, "pack.json");
    const payload = { file, answers: input.answers, note: input.note, at: happened };
    const staged = yield* Effect.promise(() =>
      stagePrivateFile(target, `${JSON.stringify(payload, null, 2)}\n`),
    );
    const rows = Effect.gen(function* () {
      yield* atWork(runId);
      yield* approvedCvFile(application, "pack");
      yield* append(runId, [{ kind: "pack", ...payload }]);
      yield* changeStatus(application, "ready");
    });
    yield* keepWithFile(staged, target, rows);
    return { file, answers: input.answers, note: input.note };
  });

/**
 * Validates and saves an application email draft for run `runId`: verifies `email` route, an
 * approved CV, no prior draft, and a safe non-symlink target path; stages the 0600 file,
 * then keeps the rows and `email.json` in one step.
 */
export const keepEmailDraft = (workspace: string, runId: number, input: EmailDraftInput) =>
  Effect.gen(function* () {
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "email")
      return yield* new WrongRoute({ id: application, expected: "email", actual: route });
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const file = yield* approvedCvFile(application, "emailDraft");
    const target = yield* resolveSafeTarget(workspace, dir, "email.json");
    const payload = { ...input, file, at: happened };
    const staged = yield* Effect.promise(() =>
      stagePrivateFile(target, `${JSON.stringify(payload, null, 2)}\n`),
    );
    const rows = Effect.gen(function* () {
      yield* atWork(runId);
      yield* approvedCvFile(application, "emailDraft");
      yield* append(runId, [{ kind: "emailDraft", ...payload }]);
      yield* changeStatus(application, "ready");
    });
    yield* keepWithFile(staged, target, rows);
    return { ...input, file };
  });

/** The email drafted for the CV `application` has now, or undefined when none was saved. */
export const latestEmailDraft = (application: number) =>
  Effect.gen(function* () {
    const events = sinceCard(yield* runsOf(application));
    const found = events.findLast((event) => event.kind === "emailDraft");
    if (found?.kind !== "emailDraft") return undefined;
    return { to: found.to, subject: found.subject, body: found.body, file: found.file };
  });

/** Built `mailto:` URL and what had to be omitted to stay under OS URL length limits. */
export interface MailtoLink {
  readonly url: string;
  readonly bodyOmitted: boolean;
  /** The subject alone was too long too. */
  readonly subjectOmitted?: true;
}

/**
 * Builds a strictly validated RFC 6068 `mailto:` URL from a saved email draft (leaving `@`
 * unencoded). If the encoded URL exceeds `MAILTO_MAX_LENGTH`, omits the body, and a subject that is
 * too long by itself, so the mail app still opens and the caller can copy them to the clipboard.
 */
export function mailtoUrl(draft: EmailDraftInput): MailtoLink {
  const to = draft.to.trim();
  if (!isValidEmail(to)) throw new InvalidEmailDraft({ reason: "invalid_recipient" });
  if (draft.subject.length === 0 || !isSingleLine(draft.subject))
    throw new InvalidEmailDraft({ reason: "invalid_subject" });
  if (!hasNoNullByte(draft.body)) throw new InvalidEmailDraft({ reason: "invalid_body" });
  const base = `mailto:${to}?subject=${encodeURIComponent(draft.subject)}`;
  const full = `${base}&body=${encodeURIComponent(draft.body.replaceAll(/\r\n?|\n/gu, "\r\n"))}`;
  if (full.length <= MAILTO_MAX_LENGTH) return { url: full, bodyOmitted: false };
  if (base.length <= MAILTO_MAX_LENGTH) return { url: base, bodyOmitted: true };
  return { url: `mailto:${to}`, bodyOmitted: true, subjectOmitted: true };
}
