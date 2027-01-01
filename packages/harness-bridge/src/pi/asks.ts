// The cards for what Pi asks with the person's own setup (ARCHITECTURE §3.3, "User override"):
// each step, by ApplyCalm's own extension (own-extension.ts), and the dialogs of the person's. The
// shapes are those of Pi 1.10.0 and 1.12.0. The owner reads every change to this file line by line
// (rule 28).
import { Option, Schema } from "effect";
import { type AcpCard, answerTo, areChoices, asJson, builtInAsk } from "../acp/asks.ts";
import { editsCard, type Places, writeCard } from "../acp/file-cards.ts";
import type { AskPerson, HarnessAsk } from "../asks.ts";
import { NO, YES } from "./own-extension.ts";
import { ScriptSteps } from "./script-steps.ts";

const PI = "Pi";
const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change a text file with edit, where each oldText is in the file once and word for word, or write a whole text file with write.";

const input = {
  input: Schema.optionalKey(Schema.Unknown),
  tool: Schema.String,
  call: Schema.String,
  /** The call of the script that takes this step. */
  script: Schema.optionalKey(Schema.String),
};
const Step = Schema.Union([
  Schema.Struct({
    from: Schema.Literal("pi"),
    ...input,
    cwd: Schema.String,
    home: Schema.String,
  }),
  Schema.Struct({ from: Schema.Literal("server"), ...input, server: Schema.String }),
  Schema.Struct({
    from: Schema.Literal("extension"),
    ...input,
    source: Schema.optionalKey(Schema.String),
    path: Schema.optionalKey(Schema.String),
  }),
]);
type Step = typeof Step.Type;
const readStep = Schema.decodeUnknownOption(Schema.fromJsonString(Step));

// A part these do not know could change what a yes does, so the whole input is shown in their place.
const whole = { onExcessProperty: "error" } as const;
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({ command: Schema.String, timeout: Schema.optionalKey(Schema.Number) }),
  whole,
);
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({ path: Schema.String, content: Schema.String }),
  whole,
);
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    path: Schema.String,
    edits: Schema.NonEmptyArray(Schema.Struct({ oldText: Schema.String, newText: Schema.String })),
  }),
  whole,
);

// Pi 1.10 drops an `@` in front of a path and reads each of these as a plain space. 1.12 does not.
const READ_TWO_WAYS = /^@|[\u00A0\u2000-\u200A\u202F\u205F\u3000]/u;

/** The card of a call that changes a file, or nothing where the person could not judge it. */
function fileCard(given: unknown, places: Places): AcpCard | undefined {
  const write = Option.getOrUndefined(readWrite(given));
  const edit = Option.getOrUndefined(readEdit(given));
  if (READ_TWO_WAYS.test(write?.path ?? edit?.path ?? "")) return undefined;
  if (write) return writeCard(write.path, write.content, places);
  const words = edit?.edits.map(({ oldText, newText }) => ({ old: oldText, now: newText }));
  return edit && words && editsCard(edit.path, words, places);
}

/** The name a person knows an extension by: its package, its file, or its folder with the file. */
function extensionName({ source = "", path = "" }: { source?: string; path?: string }) {
  if (/^(?:npm|git):/u.test(source)) return source;
  const parts = path.split(/[\\/]/u).filter((part) => part !== "");
  return parts.slice(/^index\.[^.]+$/u.test(parts.at(-1) ?? "") ? -2 : -1).join("/") || PI;
}

/** The card for a step, or the words the agent hears with a no at once. */
function cardOf(step: Step): AcpCard | string {
  const { tool, input: gets } = step;
  if (step.from !== "pi") {
    const server = step.from === "server" ? step.server : extensionName(step);
    return { ask: { kind: "server", server, tool, message: "", ...asJson(gets) } };
  }
  const { cwd, home } = step;
  if (isChange(step)) return fileCard(gets, { cwd, home }) ?? HIDDEN;
  const isShell = tool === "bash" || tool === "powershell";
  const command = isShell ? Option.getOrUndefined(readCommand(gets))?.command : undefined;
  if (command === undefined) return { ask: builtInAsk(PI, tool, gets) };
  return { ask: { kind: "command", command, cwd, access: [] } };
}

const words = Schema.optionalKey(Schema.String);
const readDialog = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      method: Schema.Literals(["select", "confirm", "input", "editor"]),
      title: words,
      message: words,
      placeholder: words,
      prefill: words,
      options: Schema.optionalKey(Schema.Array(Schema.String)),
      /** When Pi stops to wait, in milliseconds. */
      timeout: Schema.optionalKey(Schema.Number),
    }),
  ),
);
type Dialog = Option.Option.Value<ReturnType<typeof readDialog>>;

const textOf = (...parts: readonly (string | undefined)[]) =>
  parts.filter((part) => part?.trim()).join("\n");

/** The dialog of an extension as a question, or nothing where a card can't hold it. */
function questionOf({ method, title, placeholder, prefill, options = [] }: Dialog) {
  const labels = options.map((option) => option.trim());
  const question = textOf(title, placeholder);
  // The person would have to write a text over that the extension gives them to change.
  const isHidden = method === "editor" && textOf(prefill) !== "";
  const isClear = method === "select" ? labels.length > 0 && areChoices(labels) : !isHidden;
  if (question === "" || !isClear) return undefined;
  const choices = labels.map((label) => ({ label, description: "" }));
  const asked = { id: "dialog", header: "", question, options: choices };
  const ask: HarnessAsk = {
    kind: "questions",
    questions: [{ ...asked, other: method !== "select" }],
  };
  return { ask, answers: new Map(labels.map((label, index) => [label, options[index]])) };
}

const LONGEST_WAIT = 2 ** 31 - 1;

/** The answer to a dialog of the person's own extensions, which don't say who they are. */
async function dialogAnswer(dialog: Dialog, person: AskPerson | undefined, gone: AbortSignal) {
  const none = { cancelled: true };
  const { method, title, message, timeout = 0 } = dialog;
  const ends = timeout > 0 ? [AbortSignal.timeout(Math.min(timeout, LONGEST_WAIT))] : [];
  const until = AbortSignal.any([gone, ...ends]);
  if (method === "confirm") {
    const ask: HarnessAsk = { kind: "server", server: PI, message: textOf(title, message) };
    const { allowed } = await answerTo(person, { ask }, until);
    return allowed ? { confirmed: true } : none;
  }
  const question = questionOf(dialog);
  if (question === undefined) return none;
  const { ask, answers } = question;
  const given = await answerTo(person, { ask }, until);
  const said = given.allowed ? given.answers?.["dialog"] : undefined;
  const value = method === "select" ? answers.get(said ?? "") : said;
  return value === undefined ? none : { value };
}

const isChange = ({ from, tool }: Step) => from === "pi" && (tool === "write" || tool === "edit");

/** What Pi hears for a step: a yes, or why not. */
async function stepAnswer(step: Step, person: AskPerson | undefined, until: AbortSignal) {
  const card = cardOf(step);
  if (typeof card === "string") return card;
  return (await answerTo(person, card, until)).allowed ? YES : NO;
}

export interface PiAnswers {
  /** What Pi hears for a dialog that it sent as `line`, before `gone` aborts. */
  readonly answer: (line: string, gone: AbortSignal) => Promise<object>;
  /** Pi is done with the step or the script `call`. */
  readonly ended: (call: string) => void;
}

/** Answers Pi's dialogs by `person`, where `mark` tells ApplyCalm's own from any other's. */
export function piAsks(person: AskPerson | undefined, mark: string): PiAnswers {
  const scripts = new ScriptSteps();
  return {
    ended: (call) => scripts.ended(call),
    answer: async (line, gone) => {
      const dialog = Option.getOrUndefined(readDialog(line));
      if (dialog === undefined) return { cancelled: true };
      if (dialog.title !== mark) return dialogAnswer(dialog, person, gone);
      const step = Option.getOrUndefined(readStep(dialog.placeholder));
      if (step === undefined) return { value: HIDDEN };
      const ask = (until: AbortSignal) => stepAnswer(step, person, until);
      const { call, script } = step;
      const isScript = step.from === "pi" && step.tool === "codemode";
      const about = { call, changes: isChange(step), isScript };
      if (script !== undefined)
        return { value: await scripts.alone({ ...about, script }, gone, ask) };
      const said = await ask(gone);
      if (said === YES) scripts.allowed(about);
      return { value: said };
    },
  };
}
