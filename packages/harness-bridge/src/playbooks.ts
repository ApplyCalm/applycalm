// The playbooks ApplyCalm ships (ATS_PLAYBOOKS): which one a page's address matches, what of
// each the app keeps, and the guard fields handed to the action guard (never to the agent).
import type { GuardPlaybook } from "@applycalm/browser-engine/guard/act";
import { Schema } from "effect";

const NonEmpty = Schema.String.check(Schema.isMinLength(1));
const AllowedButton = Schema.Union([NonEmpty, Schema.Record(NonEmpty, NonEmpty)]);

/** A playbook's front matter, including guard fields kept out of `ac_playbook_get`. */
export const PlaybookFront = Schema.Struct({
  id: NonEmpty,
  name: NonEmpty,
  version: Schema.Int,
  status: Schema.Literals(["draft", "tested"]),
  url_patterns: Schema.Array(NonEmpty).check(Schema.isMinLength(1)),
  tier: Schema.Literals(["primary", "community"]),
  requires_login: Schema.Boolean,
  form_shape: Schema.Literals(["single_page", "multi_step"]),
  allowed_buttons: Schema.Array(AllowedButton),
  submit_request_patterns: Schema.Array(NonEmpty),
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

/**
 * Matches a playbook URL pattern against a parsed HTTP(S) URL. When the pattern has a `/` before
 * any `?`, its host glob is matched strictly against `url.host` and its path glob against
 * `url.pathname` (plus `url.search` only when the pattern has `?`), so `*` never crosses host,
 * path, or query boundaries.
 */
function patternMatches(pattern: string, url: URL): boolean {
  const slash = pattern.indexOf("/");
  const query = pattern.indexOf("?");
  if (slash !== -1 && (query === -1 || slash < query)) {
    if (!globMatches(pattern.slice(0, slash), url.host)) return false;
    if (query === -1) return globMatches(pattern.slice(slash), url.pathname);
    return (
      globMatches(pattern.slice(slash, query), url.pathname) &&
      globMatches(pattern.slice(query), url.search)
    );
  }
  return globMatches(pattern, `${url.host}${url.pathname}${url.search}`);
}

/** The first of `playbooks` whose patterns match `address`, a web page's, if any. */
export function playbookFor(playbooks: readonly Playbook[], address: string): Playbook | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return playbooks.find((playbook) =>
    playbook.url_patterns.some((pattern) => patternMatches(pattern, url)),
  );
}

function buttonNames(entries: Playbook["allowed_buttons"]): string[] {
  return entries.flatMap((entry) => (typeof entry === "string" ? [entry] : Object.values(entry)));
}

/** Projects a shipped playbook into the fields read by the browser action guard. */
export function guardPlaybookOf(playbook: Playbook): GuardPlaybook {
  return {
    status: playbook.status,
    allowedButtons: buttonNames(playbook.allowed_buttons),
    // Layer 3 request hold is not built yet (PROGRESS Next 23), so submit-type clicks stay held.
    submitRequests: [],
    multiStep: playbook.form_shape === "multi_step",
  };
}
