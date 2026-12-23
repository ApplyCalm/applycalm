// What a person's own MCP server asks them through Codex, and what a yes sends it. It follows T3
// Code's CodexMcpElicitation.ts: a yes holds once, and picks no choice that a server would remember.
import { Option, Schema } from "effect";
import type { CodexAsk } from "./approvals.ts";

const Text = Schema.optionalKey(Schema.NullOr(Schema.String));
const Field = Schema.Struct({
  type: Text,
  title: Text,
  description: Text,
  default: Schema.optionalKey(Schema.Unknown),
  enum: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
  oneOf: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Struct({ const: Schema.String })))),
});
type Field = typeof Field.Type;

const readForm = Schema.decodeUnknownOption(
  Schema.Struct({
    serverName: Schema.String,
    // An address to open and a check of who the person is take more than a yes.
    mode: Schema.Literals(["form", "openai/form", "openaiForm"]),
    message: Schema.String,
    requestedSchema: Schema.Struct({
      properties: Schema.optionalKey(Schema.Record(Schema.String, Field)),
      required: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
    }),
    _meta: Schema.optionalKey(Schema.Unknown),
  }),
);
const readToolParams = Schema.decodeUnknownOption(
  Schema.Struct({ tool_params: Schema.Record(Schema.String, Schema.Unknown) }),
);

const LASTS = /session|always|permanent|forever|persist|remember/i;
const ONCE = /^(?:once|accept|approve|allow)(?:[_\s-]*(?:once(?:[_\s-]*only)?|this[_\s-]*time))?$/i;

/** What a yes puts in `field`: its "once" choice, else what the server fills in itself. */
function onceIn(key: string, field: Field): unknown {
  const options = [...(field.oneOf ?? []).map((option) => option.const), ...(field.enum ?? [])];
  const once = options.find((option) => ONCE.test(option.trim()));
  if (once !== undefined) return once;
  const lasts = LASTS.test(`${key} ${field.title ?? ""} ${field.description ?? ""}`);
  if (field.type === "boolean" && lasts) return false;
  const given = field.default ?? undefined;
  // A choice the server would remember stays out, also when it is the one filled in.
  return lasts || LASTS.test(JSON.stringify(given) ?? "") ? undefined : given;
}

/** What the card shows of `values` under `name`: nothing when there are none. */
const shown = (name: "sends" | "toolGets", values: Readonly<Record<string, unknown>> = {}) =>
  Object.keys(values).length === 0 ? {} : { [name]: JSON.stringify(values, null, 2) };

const isApplyCalms = Schema.is(Schema.Struct({ serverName: Schema.Literal("applycalm") }));

/**
 * What a form of the person's own server asks, or nothing when the locked answer stands: a form of
 * ApplyCalm's own server, and one with a field that a yes alone leaves empty.
 */
export function readElicitation(params: unknown): CodexAsk | undefined {
  if (isApplyCalms(params)) return undefined;
  const form = Option.getOrUndefined(readForm(params));
  if (form === undefined) return undefined;
  const { properties = {}, required } = form.requestedSchema;
  const filled = Object.entries(properties).flatMap(([key, field]) => {
    const value = onceIn(key, field);
    return value === undefined ? [] : [[key, value] as const];
  });
  const content = Object.fromEntries(filled);
  if ((required ?? []).some((key) => !Object.hasOwn(content, key))) return undefined;
  const tool = Option.getOrUndefined(readToolParams(form["_meta"]))?.tool_params;
  return {
    ask: {
      kind: "server",
      server: form.serverName,
      message: form.message,
      // A server writes its own tool's part, so what a yes sends never hides behind it.
      ...shown("sends", content),
      ...shown("toolGets", tool),
    },
    allow: () => ({ action: "accept", content, _meta: null }),
  };
}
