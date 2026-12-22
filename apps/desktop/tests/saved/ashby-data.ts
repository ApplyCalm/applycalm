// Ashby's page asks its server for everything by POST to one address: the form's questions, each
// answer as a person gives it, and the application itself. This tells the one read from the rest.
import { Option, Schema } from "effect";

const Asked = Schema.Struct({
  operationName: Schema.String,
  variables: Schema.Record(Schema.String, Schema.Unknown),
  query: Schema.String,
});
export type Asked = typeof Asked.Type;

const readAsked = Schema.decodeUnknownOption(Schema.fromJsonString(Asked));
const FormAsked = Schema.Struct({
  organizationHostedJobsPageName: Schema.String,
  jobPostingId: Schema.String,
});
const readFormAsked = Schema.decodeUnknownOption(FormAsked);

const ORIGIN = "https://jobs.ashbyhq.com";
const DATA_PATH = "/api/non-user-graphql";
const READ = "ApiJobPosting";

/** What a POST of `body` to `address` asks of Ashby, or nothing for any other address or body. */
export function askedOfAshby(address: string, body: string): Asked | undefined {
  const { origin, pathname } = new URL(address);
  if (origin !== ORIGIN || pathname !== DATA_PATH) return undefined;
  return Option.getOrUndefined(readAsked(body));
}

/** Whether `asked` only reads: its words hold a query and no mutation, so it can change nothing. */
export const isRead = ({ operationName, query }: Asked): boolean =>
  query.startsWith(`query ${operationName}(`) && !/\b(mutation|subscription)\b/i.test(query);

/** The one request that may be passed on by POST, and the address its copy is kept under. */
export interface FormRead {
  readonly place: string;
  readonly body: string;
}

/**
 * The read of a form's questions, made anew from its parts, or nothing for any other request. It
 * can neither save an answer nor send an application (`isRead`).
 */
export function formReadOf(address: string, body: string): FormRead | undefined {
  const asked = askedOfAshby(address, body);
  if (asked === undefined || asked.operationName !== READ || !isRead(asked)) return undefined;
  const form = readFormAsked(asked.variables);
  if (Option.isNone(form)) return undefined;
  const { organizationHostedJobsPageName: company, jobPostingId: job } = form.value;
  return {
    place: `${ORIGIN}${DATA_PATH}?op=${READ}&form=${encodeURIComponent(`${company}/${job}`)}`,
    body: JSON.stringify({ operationName: READ, variables: form.value, query: asked.query }),
  };
}
