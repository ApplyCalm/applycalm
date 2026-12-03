// The playbooks ApplyCalm ships (ATS_PLAYBOOKS): which one a page's address matches, and what of
// each the app keeps. The guard's fields stay out until the guard reads them (PROGRESS, Next 23).
// Claude chose these while the owner was away (PROGRESS, Questions 26).
import { Schema } from "effect";

/** A playbook's front matter, as far as the app reads it. */
export const PlaybookFront = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  name: Schema.String.check(Schema.isMinLength(1)),
  version: Schema.Int,
  status: Schema.Literals(["draft", "tested"]),
  url_patterns: Schema.Array(Schema.String.check(Schema.isMinLength(1))).check(
    Schema.isMinLength(1),
  ),
  tier: Schema.Literals(["primary", "community"]),
  requires_login: Schema.Boolean,
  form_shape: Schema.Literals(["single_page", "multi_step"]),
});

/** A shipped playbook: its front matter's facts and its Markdown text, the agent's guidance. */
export const PlaybookSchema = Schema.Struct({ ...PlaybookFront.fields, guidance: Schema.String });
export type Playbook = typeof PlaybookSchema.Type;

/** The list the build writes beside the main process, as JSON. */
export const ShippedPlaybooks = Schema.Array(PlaybookSchema);

/** Reads the list the build wrote, and throws on one that breaks the schema. */
export const parsePlaybooks = Schema.decodeUnknownSync(Schema.fromJsonString(ShippedPlaybooks));

/**
 * What a playbook's patterns match of a web page's address: its host, path and query, as
 * `host/path?query`. No sign-in and no fragment, so neither can pass for a system's host or query.
 */
export function matchedPart(address: string): string | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return `${url.host}${url.pathname}${url.search}`;
}

/** Whether `pattern`, where `*` stands for any text, matches the whole of `text`. */
function globMatches(pattern: string, text: string): boolean {
  const [first = "", ...rest] = pattern.split("*");
  const last = rest.pop();
  if (last === undefined) return text === first;
  const end = text.length - last.length;
  if (end < first.length || !text.startsWith(first) || !text.endsWith(last)) return false;
  let at = first.length;
  for (const middle of rest) {
    const found = text.indexOf(middle, at);
    if (found === -1 || found + middle.length > end) return false;
    at = found + middle.length;
  }
  return true;
}

/** The first of `playbooks` whose patterns match `address`, a web page's, if any. */
export function playbookFor(playbooks: readonly Playbook[], address: string): Playbook | undefined {
  const part = matchedPart(address);
  if (part === undefined) return undefined;
  return playbooks.find((playbook) =>
    playbook.url_patterns.some((pattern) => globMatches(pattern, part)),
  );
}
