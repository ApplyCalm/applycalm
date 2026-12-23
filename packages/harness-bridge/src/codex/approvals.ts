// Shows the person what Codex asks before it acts, in a run with their own setup alone
// (ARCHITECTURE §3.3, "User override"). A request the person cannot judge from what it says, and
// one a single yes cannot answer, gets the locked answer. The owner reads every change to this
// file line by line (rule 28). The shapes are Codex 0.179.0's own, from `codex app-server
// generate-ts --experimental`.
import { Deferred, Effect, Option, Schema } from "effect";
import type { AskAccess, AskAnswer, AskChange, AskPerson, HarnessAsk } from "../asks.ts";
import type { Answerer, CodexEvent } from "./client.ts";
import { readElicitation } from "./elicitation.ts";
import { lockedAnswer } from "./lockdown.ts";

/** What Codex asks, and what a yes of the person sends back. */
export interface CodexAsk {
  readonly ask: HarnessAsk;
  readonly allow: (answers: Readonly<Record<string, string>>) => unknown;
}

const Text = Schema.optionalKey(Schema.NullOr(Schema.String));
const Paths = Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String)));
const Special = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["root", "minimal", "tmpdir", "slash_tmp"]) }),
  Schema.Struct({ kind: Schema.Literal("project_roots"), subpath: Text }),
  Schema.Struct({ kind: Schema.Literal("unknown"), path: Schema.String, subpath: Text }),
]);
const EntryPath = Schema.Union([
  Schema.Struct({ type: Schema.Literal("path"), path: Schema.String }),
  Schema.Struct({ type: Schema.Literal("glob_pattern"), pattern: Schema.String }),
  Schema.Struct({ type: Schema.Literal("special"), value: Special }),
]);
const Entry = Schema.Struct({
  path: EntryPath,
  access: Schema.Literals(["read", "write", "deny"]),
});
const Permissions = Schema.Struct({
  network: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ enabled: Schema.NullOr(Schema.Boolean) })),
  ),
  fileSystem: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        read: Paths,
        write: Paths,
        globScanMaxDepth: Schema.optionalKey(Schema.Number),
        entries: Schema.optionalKey(Schema.Array(Entry)),
      }),
    ),
  ),
});
type Permissions = typeof Permissions.Type;

const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    kind: Schema.optionalKey(Schema.Literals(["command", "humanCommand", "writeStdin"])),
    reason: Text,
    networkApprovalContext: Schema.optionalKey(
      Schema.NullOr(Schema.Struct({ host: Schema.String, protocol: Schema.String })),
    ),
    command: Text,
    cwd: Text,
    additionalPermissions: Schema.optionalKey(Schema.NullOr(Permissions)),
    availableDecisions: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Unknown))),
  }),
);
const readFiles = Schema.decodeUnknownOption(
  Schema.Struct({ itemId: Schema.String, reason: Text, grantRoot: Text }),
);
const readPermissions = Schema.decodeUnknownOption(
  Schema.Struct({ cwd: Schema.String, reason: Text, permissions: Permissions }),
);
const readInput = Schema.decodeUnknownOption(
  Schema.Struct({
    questions: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        header: Schema.String,
        question: Schema.String,
        isOther: Schema.Boolean,
        isSecret: Schema.Boolean,
        options: Schema.NullOr(
          Schema.Array(Schema.Struct({ label: Schema.String, description: Schema.String })),
        ),
      }),
    ),
  }),
);

const under = (folder: string, path: string | null | undefined) =>
  path === undefined || path === null || path === "" ? folder : `${folder}/${path}`;

const PLACES = { root: "/", slash_tmp: "/tmp", tmpdir: "$TMPDIR", minimal: ":minimal" };

/** A place as the person knows it: its path, or the name Codex's own settings give it. */
function placeOf(path: typeof EntryPath.Type, cwd: string | undefined): string {
  if (path.type === "path") return path.path;
  if (path.type === "glob_pattern") return path.pattern;
  const { value } = path;
  if (value.kind === "project_roots") return under(cwd ?? ":project_roots", value.subpath);
  if (value.kind === "unknown") return under(value.path, value.subpath);
  return PLACES[value.kind];
}

/** Each thing `permissions` asks to reach, once. Codex can name a path in the old list and the new. */
function accessIn(permissions: Permissions | null | undefined, cwd: string | undefined) {
  const files = permissions?.fileSystem;
  const access: AskAccess[] = [
    ...(files?.read ?? []).map((path) => ({ to: "read" as const, path })),
    ...(files?.write ?? []).map((path) => ({ to: "write" as const, path })),
    ...(files?.entries ?? []).map((entry) => ({
      to: entry.access === "deny" ? ("block" as const) : entry.access,
      path: placeOf(entry.path, cwd),
    })),
    ...(permissions?.network?.enabled === true ? [{ to: "network" as const }] : []),
  ];
  return [...new Map(access.map((one) => [JSON.stringify(one), one])).values()];
}

/** `reason` when Codex gives one, as a field of its own. */
const because = (reason: string | null | undefined) =>
  reason === undefined || reason === null || reason.trim() === "" ? {} : { reason };

function commandAsk(params: unknown): CodexAsk | undefined {
  const read = Option.getOrUndefined(readCommand(params));
  if (read === undefined) return undefined;
  const command = read.command ?? undefined;
  const cwd = read.cwd ?? undefined;
  const network = read.networkApprovalContext;
  const decisions = read.availableDecisions;
  if (command === undefined && !network) return undefined;
  if (decisions && !decisions.includes("accept")) return undefined;
  return {
    ask: {
      kind: "command",
      ...(command === undefined ? {} : { command }),
      ...(read.kind === "writeStdin" ? { typed: true as const } : {}),
      ...(cwd === undefined ? {} : { cwd }),
      ...(network ? { site: `${network.protocol} ${network.host}` } : {}),
      access: accessIn(read.additionalPermissions, cwd),
      ...because(read.reason),
    },
    allow: () => ({ decision: "accept" }),
  };
}

/** The files each change at work names, by the change's item, as a request names the item alone. */
export type FilesAtWork = ReadonlyMap<string, readonly AskChange[]>;

function filesAsk(params: unknown, files: FilesAtWork): CodexAsk | undefined {
  const read = Option.getOrUndefined(readFiles(params));
  // A `grantRoot` opens a folder for the rest of the session, which one yes here never does.
  if (read === undefined || (read.grantRoot ?? null) !== null) return undefined;
  const changes = files.get(read.itemId) ?? [];
  if (changes.length === 0) return undefined;
  return {
    ask: { kind: "files", changes, ...because(read.reason) },
    allow: () => ({ decision: "accept" }),
  };
}

function permissionsAsk(params: unknown): CodexAsk | undefined {
  const read = Option.getOrUndefined(readPermissions(params));
  if (read === undefined) return undefined;
  const { cwd, permissions } = read;
  const access = accessIn(permissions, cwd);
  if (access.length === 0) return undefined;
  const { network, fileSystem } = permissions;
  const granted = { ...(network ? { network } : {}), ...(fileSystem ? { fileSystem } : {}) };
  return {
    ask: { kind: "permissions", cwd, access, ...because(read.reason) },
    // The turn is the shortest time Codex takes.
    allow: () => ({ permissions: granted, scope: "turn" }),
  };
}

function inputAsk(params: unknown): CodexAsk | undefined {
  const asked = Option.getOrUndefined(readInput(params))?.questions ?? [];
  const ids = new Set(asked.map(({ id }) => id));
  if (asked.length === 0 || ids.size !== asked.length) return undefined;
  const questions = asked.map(({ id, header, question, isOther, isSecret, options }) => ({
    id,
    header,
    question,
    options: options ?? [],
    secret: isSecret,
    other: isOther || (options ?? []).length === 0,
  }));
  return {
    ask: { kind: "questions", questions },
    allow: (answers) => ({
      answers: Object.fromEntries(
        Object.entries(answers)
          .filter(([id]) => ids.has(id))
          .map(([id, answer]) => [id, { answers: [answer] }]),
      ),
    }),
  };
}

/** What a request of Codex asks the person, or nothing when the locked answer stands. */
export function readAsk(method: string, params: unknown, files: FilesAtWork): CodexAsk | undefined {
  if (method === "item/commandExecution/requestApproval") return commandAsk(params);
  if (method === "item/fileChange/requestApproval") return filesAsk(params, files);
  if (method === "item/permissions/requestApproval") return permissionsAsk(params);
  if (method === "item/tool/requestUserInput") return inputAsk(params);
  if (method === "mcpServer/elicitation/request") return readElicitation(params);
  return undefined;
}

const readChange = Schema.decodeUnknownOption(
  Schema.Struct({
    item: Schema.Struct({
      type: Schema.Literal("fileChange"),
      id: Schema.String,
      changes: Schema.Array(
        Schema.Struct({
          path: Schema.String,
          kind: Schema.Struct({
            type: Schema.Literals(["add", "update", "delete"]),
            move_path: Text,
          }),
        }),
      ),
    }),
  }),
);
const readResolved = Schema.decodeUnknownOption(
  Schema.Struct({ requestId: Schema.Union([Schema.String, Schema.Number]) }),
);

/** Keeps the files of a change from its start to its end, never what is written in them. */
function noteFiles(event: CodexEvent, files: Map<string, readonly AskChange[]>) {
  const item = Option.getOrUndefined(readChange(event.params))?.item;
  if (item === undefined) return;
  if (event.method === "item/completed") files.delete(item.id);
  if (event.method !== "item/started") return;
  const changes = item.changes.map(({ path, kind }) => ({
    change: kind.type,
    path,
    ...(typeof kind.move_path === "string" ? { movedTo: kind.move_path } : {}),
  }));
  files.set(item.id, changes);
}

/** How a run with the person's own setup answers Codex, and what it hears of Codex for that. */
export interface OwnSetupAnswers {
  readonly answer: Answerer;
  readonly heard: (event: CodexEvent) => Effect.Effect<void>;
}

/**
 * Hands each request the person can judge to `asks`, and answers as they do. A no, a card that
 * fails and a request Codex takes back all get the locked answer, as does all else Codex asks.
 */
export function ownSetupAnswers(asks: AskPerson | undefined): OwnSetupAnswers {
  if (asks === undefined) return { answer: lockedAnswer, heard: () => Effect.void };
  const files = new Map<string, readonly AskChange[]>();
  const open = new Map<string | number | undefined, Deferred.Deferred<AskAnswer>>();
  return {
    answer: (method, params, id) => {
      const asked = readAsk(method, params, files);
      const refused = lockedAnswer(method, params);
      if (asked === undefined) return refused;
      // Kept before the answer's own fiber runs, as Codex can take the request back at once.
      const takenBack = Deferred.makeUnsafe<AskAnswer>();
      open.set(id, takenBack);
      return Effect.tryPromise((gone) => asks(asked.ask, gone)).pipe(
        Effect.orElseSucceed((): AskAnswer => ({ allowed: false })),
        Effect.raceFirst(Deferred.await(takenBack)),
        Effect.flatMap((given) =>
          given.allowed ? Effect.sync(() => asked.allow(given.answers ?? {})) : refused,
        ),
        Effect.ensuring(Effect.sync(() => open.delete(id))),
      );
    },
    heard: (event) => {
      noteFiles(event, files);
      if (event.method !== "serverRequest/resolved") return Effect.void;
      const resolved = Option.getOrUndefined(readResolved(event.params));
      const takenBack = resolved === undefined ? undefined : open.get(resolved.requestId);
      return takenBack === undefined
        ? Effect.void
        : Effect.asVoid(Deferred.succeed(takenBack, { allowed: false }));
    },
  };
}
