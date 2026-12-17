import { Option, Schema } from "effect";

const event = Schema.decodeUnknownOption(
  Schema.Struct({
    sessionUpdate: Schema.String,
    toolCallId: Schema.String,
    name: Schema.optionalKey(Schema.NullOr(Schema.String)),
    status: Schema.optionalKey(Schema.NullOr(Schema.String)),
    rawOutput: Schema.optionalKey(Schema.Unknown),
  }),
);
const results = Schema.decodeUnknownOption(
  Schema.Struct({
    metadata: Schema.Struct({
      provider: Schema.Literal("tinyfish"),
      applycalmResults: Schema.Array(Schema.Struct({ url: Schema.String })),
    }),
  }),
);
// Only the native tool’s structured output can establish a source. A snippet can contain links.
export function searchResults() {
  const pending = new Set<string>();
  return (raw: unknown): string[] => {
    const parsed = event(raw);
    if (Option.isNone(parsed)) return [];
    const { sessionUpdate, toolCallId, name, status, rawOutput } = parsed.value;
    if (sessionUpdate === "tool_call" && name === "websearch") pending.add(toolCallId);
    if (sessionUpdate !== "tool_call_update" || (status !== "completed" && status !== "failed"))
      return [];
    if (!pending.delete(toolCallId) || status !== "completed") return [];
    const output = results(rawOutput);
    return Option.isSome(output)
      ? output.value.metadata.applycalmResults.map(({ url }) => url)
      : [];
  };
}
