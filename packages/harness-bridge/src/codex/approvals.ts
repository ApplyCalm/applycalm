// Shows the person what Codex asks before it acts, in a run with their own setup alone
// (ARCHITECTURE §3.3, "User override"). A request the person cannot judge from what it says, and
// one a single yes cannot answer, gets a no. The owner reads every change to this file line by line
// (rule 28). The shapes are Codex 0.180.0's own, from `codex app-server generate-ts
// --experimental`, and are the same in 0.179.0.
import { Deferred, Effect, Option, Schema } from "effect";
import {
  ASK_ANSWER_MAX,
  type AskAccess,
  type AskAnswer,
  type AskPerson,
  type HarnessAsk,
} from "../asks.ts";
import { type AtWork, judged, makeAtWork } from "./at-work.ts";
import type { Answerer, CodexEvent } from "./client.ts";
import { declinedElicitation, readElicitation } from "./elicitation.ts";
import { lockedAnswer } from "./lockdown.ts";

/** What Codex asks, and what a yes of the person sends back. */
export interface CodexAsk {
  readonly ask: HarnessAsk;
  readonly allow: (answers: Readonly<Record<string, string>>) => unknown;
  /** Whether a yes still does what the card said, where that can change while it waits. */
  readonly stands?: () => boolean;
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
    itemId: Schema.String,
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
        // The agent never handles a password (PRD §6.4), so a request with a secret is not read.
        isSecret: Schema.Literal(false),
        options: Schema.NullOr(
          Schema.Array(
            Schema.Struct({
              label: Schema.String.check(Schema.isMaxLength(ASK_ANSWER_MAX)),
              description: Schema.String,
            }),
          ),
        ),
      }),
    ),
  }),
);

const under = (folder: string, path: string | null | undefined) =>
  path === undefined || path === null || path === "" ? folder : `${folder}/${path}`;

/** A place as the person knows it: its path, or which place it is when Codex gives no path. */
function placeOf(path: typeof EntryPath.Type, cwd: string | undefined) {
  if (path.type === "path") return { path: path.path };
  if (path.type === "glob_pattern") return { path: path.pattern };
  const { value } = path;
  if (value.kind === "project_roots")
    return { path: under(cwd ?? ":project_roots", value.subpath) };
  if (value.kind === "unknown") return { path: under(value.path, value.subpath) };
  if (value.kind === "tmpdir") return { place: "temp" as const };
  if (value.kind === "minimal") return { place: "system" as const };
  return { path: value.kind === "root" ? "/" : "/tmp" };
}

/** Each thing `permissions` asks to reach, once. Codex can name a path in the old list and the new. */
function accessIn(permissions: Permissions | null | undefined, cwd: string | undefined) {
  const files = permissions?.fileSystem;
  const access: AskAccess[] = [
    ...(files?.read ?? []).map((path) => ({ to: "read" as const, path })),
    ...(files?.write ?? []).map((path) => ({ to: "write" as const, path })),
    ...(files?.entries ?? []).map((entry) => ({
      to: entry.access === "deny" ? ("block" as const) : entry.access,
      ...placeOf(entry.path, cwd),
    })),
    ...(permissions?.network?.enabled === true ? [{ to: "network" as const }] : []),
  ];
  return [...new Map(access.map((one) => [JSON.stringify(one), one])).values()];
}

/** `reason` when Codex gives one, as a field of its own. */
const because = (reason: string | null | undefined) =>
  reason === undefined || reason === null || reason.trim() === "" ? {} : { reason };

/** The address of a site, or its name alone when it is reached another way than a page is. */
const siteOf = ({ protocol, host }: { readonly protocol: string; readonly host: string }) =>
  protocol === "https" || protocol === "http" ? `${protocol}://${host}` : host;

function commandAsk(params: unknown, commands: AtWork["commands"]): CodexAsk | undefined {
  const read = Option.getOrUndefined(readCommand(params));
  if (read === undefined) return undefined;
  const command = read.command ?? undefined;
  const cwd = read.cwd ?? undefined;
  const network = read.networkApprovalContext;
  const decisions = read.availableDecisions;
  if (command === undefined && !network) return undefined;
  // Words typed into a command mean nothing without it, and Codex names its item alone.
  const into = read.kind === "writeStdin" ? commands.get(read.itemId) : undefined;
  if (read.kind === "writeStdin" && into === undefined) return undefined;
  if (decisions && !decisions.includes("accept")) return undefined;
  return {
    ask: {
      kind: "command",
      ...(command === undefined ? {} : { command }),
      ...(into === undefined ? {} : { into }),
      ...(cwd === undefined ? {} : { cwd }),
      ...(network ? { site: siteOf(network) } : {}),
      access: accessIn(read.additionalPermissions, cwd),
      ...because(read.reason),
    },
    allow: () => ({ decision: "accept" }),
  };
}

function filesAsk(params: unknown, files: AtWork["files"]): CodexAsk | undefined {
  const read = Option.getOrUndefined(readFiles(params));
  // A `grantRoot` opens a folder for the rest of the session, which one yes here never does.
  if (read === undefined || (read.grantRoot ?? null) !== null) return undefined;
  const card = judged(files.get(read.itemId) ?? []);
  if (card === undefined || card.changes.length === 0) return undefined;
  return {
    ask: { kind: "files", changes: card.changes, ...because(read.reason) },
    // The files can change, and a link can lead elsewhere, while the card waits.
    stands: card.stands,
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
  const questions = asked.map(({ id, header, question, isOther, options }) => ({
    id,
    header,
    question,
    options: options ?? [],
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

const SERVER_ASKS = "mcpServer/elicitation/request";

/** What a request of Codex asks the person, or nothing when a no stands. */
function readAsk(method: string, params: unknown, work: AtWork): CodexAsk | undefined {
  if (method === "item/commandExecution/requestApproval") return commandAsk(params, work.commands);
  if (method === "item/fileChange/requestApproval") return filesAsk(params, work.files);
  if (method === "item/permissions/requestApproval") return permissionsAsk(params);
  if (method === "item/tool/requestUserInput") return inputAsk(params);
  if (method === SERVER_ASKS) return readElicitation(params);
  return undefined;
}

const readResolved = Schema.decodeUnknownOption(
  Schema.Struct({ requestId: Schema.Union([Schema.String, Schema.Number]) }),
);

/** The no to a request, which for a form of the person's own server never depends on the form. */
const refusalOf: Answerer = (method, params, id) => {
  const declined = method === SERVER_ASKS ? declinedElicitation(params) : undefined;
  return declined === undefined ? lockedAnswer(method, params, id) : Effect.succeed(declined);
};

/** How a run with the person's own setup answers Codex, and what it hears of Codex for that. */
export interface OwnSetupAnswers {
  readonly answer: Answerer;
  readonly heard: (event: CodexEvent) => Effect.Effect<void>;
}

/**
 * Hands each request the person can judge to `asks`, and answers as they do. A no, a card that
 * fails, a yes that no longer stands and a request Codex takes back all get a no, as does all else
 * Codex asks.
 */
export function ownSetupAnswers(asks: AskPerson | undefined): OwnSetupAnswers {
  if (asks === undefined) return { answer: lockedAnswer, heard: () => Effect.void };
  const work = makeAtWork();
  const open = new Map<string | number | undefined, Deferred.Deferred<AskAnswer>>();
  return {
    answer: (method, params, id) => {
      const asked = readAsk(method, params, work);
      const refused = refusalOf(method, params, id);
      if (asked === undefined) return refused;
      // Kept before the answer's own fiber runs, as Codex can take the request back at once.
      const takenBack = Deferred.makeUnsafe<AskAnswer>();
      const stands = asked.stands ?? (() => true);
      open.set(id, takenBack);
      return Effect.tryPromise((gone) => asks(asked.ask, gone, stands)).pipe(
        Effect.orElseSucceed((): AskAnswer => ({ allowed: false })),
        Effect.raceFirst(Deferred.await(takenBack)),
        Effect.flatMap((given) =>
          given.allowed && stands() ? Effect.sync(() => asked.allow(given.answers ?? {})) : refused,
        ),
        Effect.ensuring(Effect.sync(() => open.delete(id))),
      );
    },
    heard: (event) => {
      work.heard(event);
      if (event.method !== "serverRequest/resolved") return Effect.void;
      const resolved = Option.getOrUndefined(readResolved(event.params));
      const takenBack = resolved === undefined ? undefined : open.get(resolved.requestId);
      return takenBack === undefined
        ? Effect.void
        : Effect.asVoid(Deferred.succeed(takenBack, { allowed: false }));
    },
  };
}
