// What a person's own MCP server asks them through Codex, and what a yes sends it. It follows T3
// Code's CodexMcpElicitation.ts: a yes holds once, and picks no choice that a server would remember.
import { Option, Schema } from "effect";
import type { CodexAsk } from "./approvals.ts";

const Text = Schema.optionalKey(Schema.NullOr(Schema.String));
const Texts = Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String)));
const Rule = Schema.optionalKey(Schema.Unknown);
const Field = Schema.Struct({
  type: Schema.optionalKey(
    Schema.NullOr(Schema.Literals(["string", "number", "integer", "boolean"])),
  ),
  title: Text,
  description: Text,
  default: Schema.optionalKey(
    Schema.NullOr(Schema.Union([Schema.String, Schema.Number, Schema.Boolean])),
  ),
  enum: Texts,
  enumNames: Texts,
  oneOf: Schema.optionalKey(
    Schema.NullOr(Schema.Array(Schema.Struct({ const: Schema.String, title: Text }))),
  ),
  // How an answer must look. A default is the server's own, so nothing here is checked.
  minLength: Rule,
  maxLength: Rule,
  minimum: Rule,
  maximum: Rule,
  format: Rule,
  pattern: Rule,
});
type Field = typeof Field.Type;

// A part this does not know could change what an answer means, so a form with one is not read.
const readFields = Schema.decodeUnknownOption(
  Schema.Struct({
    $schema: Rule,
    type: Rule,
    additionalProperties: Rule,
    properties: Schema.optionalKey(Schema.Record(Schema.String, Field)),
    required: Texts,
  }),
  { onExcessProperty: "error" },
);
const readForm = Schema.decodeUnknownOption(
  Schema.Struct({
    serverName: Schema.String,
    // An address to open and a check of who the person is take more than a yes.
    mode: Schema.Literals(["form", "openai/form", "openaiForm"]),
    message: Schema.String,
    requestedSchema: Schema.Unknown,
    _meta: Schema.optionalKey(Schema.Unknown),
  }),
);
const readToolParams = Schema.decodeUnknownOption(
  Schema.Struct({ tool_params: Schema.Record(Schema.String, Schema.Unknown) }),
);

// Words of a choice that holds longer than the one request, or that turns a later question off.
const LASTS =
  /session|always|permanent|forever|persist|remember|future|expir|\b(?:again|never|until|every|each|next|later|from now|no longer|ttl|duration)\b/;
const ONCE =
  /^(?:(?:(?:accept|approve|allow) ?)?(?:(?:just|only) )?(?:once|this time)(?: only)?|accept|approve|allow)$/;
const SAYS_ONCE = /once|this time/;
const ASKS_NO_MORE =
  /\b(?:dont|do not|never|stop|skip) (?:ask|prompt|confirm)\w*(?: me)?(?: again)?\b/;
// A choice's value beside a title that says once: a bare number or a yes.
const PLAIN = /^(?:\d+|yes|true|ok)$/;
// The words of a tick box that keeps an answer, none of which turns its meaning round.
const KEEPS = new Set(
  `remember persist always accept approve allow save my me this the your choice decision answer
  permission tool server action call calls request requests for in it a to and all again future
  session time`.split(/\s+/),
);

/** `texts` as plain words, so `dontAskAgain` and "Don't ask again" read the same. */
const wordsOf = (...texts: readonly (string | null | undefined)[]) =>
  texts
    .map((text) => (text ?? "").replaceAll(/['\u2019]/g, "").replaceAll(/([a-z])([A-Z])/g, "$1 $2"))
    .join(" ")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

/** What a yes puts in one field, with the title a choice has for the person. */
interface Filled {
  readonly value: string | number | boolean;
  readonly title?: string | null | undefined;
}

/** The choice that allows this once, by its value and by the title the person reads. */
function onceAmong(field: Field, lasting: boolean): Filled | undefined {
  const choices = [
    ...(field.oneOf ?? []).map((option) => ({ value: option.const, title: option.title })),
    ...(field.enum ?? []).map((value, index) => ({ value, title: field.enumNames?.[index] })),
  ];
  const once = choices.filter((choice) => {
    const [value, title] = [wordsOf(choice.value), wordsOf(choice.title)];
    if (LASTS.test(`${value} ${title}`)) return false;
    return title === ""
      ? ONCE.test(value)
      : ONCE.test(title) && (ONCE.test(value) || PLAIN.test(value));
  });
  const says = once.find(({ value, title }) => SAYS_ONCE.test(wordsOf(value, title)));
  // A bare "Allow" in a field on what to remember does not say for how long.
  return says ?? (lasting ? undefined : once[0]);
}

/** Whether a no to a tick box of these words is sure to leave nothing behind. */
const offKeepsNothing = (words: string) =>
  words
    .split(ASKS_NO_MORE)
    .flatMap((part) => part.split(" "))
    .every((word) => word === "" || KEEPS.has(word));

/**
 * What a yes puts in `field`, or nothing when no value is sure to hold for this request alone: the
 * choice that says once, a no to a box that keeps the answer, and else the server's own words.
 */
function onceIn(key: string, field: Field): Filled | undefined {
  const words = wordsOf(key, field.title, field.description);
  const lasting = LASTS.test(words) || ASKS_NO_MORE.test(words);
  if (field.enum || field.oneOf) return onceAmong(field, lasting);
  const given = field.default ?? undefined;
  if (field.type === "boolean" || typeof given === "boolean")
    return lasting && offKeepsNothing(words) ? { value: false } : undefined;
  if (lasting || given === undefined) return undefined;
  const said = wordsOf(String(given));
  return said === "" || LASTS.test(said) ? undefined : { value: given };
}

const named = (name: unknown, ...titles: readonly (string | null | undefined)[]) => {
  const given = titles.filter((title) => (title ?? "").trim() !== "");
  const more = given.length === 0 ? "" : ` (${given.map((one) => JSON.stringify(one)).join(", ")})`;
  return `${JSON.stringify(name)}${more}`;
};

const isApplyCalms = Schema.is(Schema.Struct({ serverName: Schema.Literal("applycalm") }));

/** The no to a form of the person's own server, which takes nothing from the form. */
export const declinedElicitation = (params: unknown) =>
  isApplyCalms(params) ? undefined : { action: "decline", content: null, _meta: null };

/** What a yes sends, field by field, or nothing when a field would go empty or could last. */
function filledIn(requested: unknown) {
  const form = Option.getOrUndefined(readFields(requested));
  if (form === undefined) return undefined;
  const { properties = {}, required } = form;
  const content: [string, Filled["value"]][] = [];
  const lines: string[] = [];
  for (const [key, field] of Object.entries(properties)) {
    const filled = onceIn(key, field);
    if (filled === undefined) return undefined;
    content.push([key, filled.value]);
    const name = named(key, field.title, field.description);
    lines.push(`${name}: ${named(filled.value, filled.title)}`);
  }
  if ((required ?? []).some((key) => !Object.hasOwn(properties, key))) return undefined;
  return { content: Object.fromEntries(content), sends: lines.join("\n") };
}

/** What a form asks, and the yes that sends it. */
interface FormAsk extends CodexAsk {
  readonly allow: (answers?: Readonly<Record<string, string>>) => {
    readonly action: "accept";
    readonly content: Readonly<Record<string, Filled["value"]>>;
    readonly _meta: null;
  };
}

/**
 * What a form of the person's own server asks, or nothing when a no stands: a form of ApplyCalm's
 * own server, and one with a field that a yes alone leaves empty, or whose value could last.
 */
export function readElicitation(params: unknown): FormAsk | undefined {
  if (isApplyCalms(params)) return undefined;
  const form = Option.getOrUndefined(readForm(params));
  const filled = form && filledIn(form.requestedSchema);
  if (form === undefined || filled === undefined) return undefined;
  const { content, sends } = filled;
  const tool = Option.getOrUndefined(readToolParams(form["_meta"]))?.tool_params ?? {};
  return {
    ask: {
      kind: "server",
      server: form.serverName,
      message: form.message,
      // A server writes its own tool's part, so what a yes sends never hides behind it.
      ...(sends === "" ? {} : { sends }),
      ...(Object.keys(tool).length === 0 ? {} : { toolGets: JSON.stringify(tool, null, 2) }),
    },
    allow: () => ({ action: "accept", content, _meta: null }),
  };
}
