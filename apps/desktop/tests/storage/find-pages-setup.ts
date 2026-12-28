// A web search that gave two made-up pages, for the tests of what comes of them. Made-up data only
// (AGENTS.md, rule 8).
import { agreeToSite } from "@applycalm/core/look-sites";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { CODEX, flowOn, type Given, LIST, LISTED, SITE, started } from "./find-flow-setup.ts";

export const WORDS = ["Frontend jobs in Berlin", "no agencies"];
export const ASK = { search: null, wishes: WORDS, to: CODEX };
export const PAGE = { address: LIST, title: "Map jobs", why: "Lists 310 jobs" };
export const OTHER = {
  address: "https://orchard.example.com/careers",
  title: "Careers",
  why: "",
};
type Told = NonNullable<Parameters<typeof fakeHarness>[2]>;
export const finds = (told?: Told) => () =>
  fakeHarness([], { finds: [[LIST], [OTHER.address]], says: JSON.stringify([PAGE, OTHER]) }, told);

/** What a press on Read its jobs asks for the first page. */
export const LOOK = { page: "1", wishes: [], agreed: null, more: false, again: false, skip: [] };

/** The turn that reads a list, with an answer to each of the two wishes. */
export function lists() {
  const wishes = ["yes", "unknown"].map((holds) => ({ holds, quote: "" }));
  const jobs = LISTED.arguments.jobs.map((job) => ({ ...job, wishes }));
  return fakeHarness([{ ...LISTED, arguments: { ...LISTED.arguments, jobs } }]);
}

/** A search with its pages, on whose site no card was agreed to. */
export async function searchedFor(given: Given = {}) {
  const on = await flowOn({ turns: [finds()], profile: false, ...given });
  const search = started(await on.flow.search(ASK));
  await on.look(search);
  return { ...on, search, ask: { ...LOOK, search: String(search) } };
}

/** The same, whose site the person said yes to. */
export async function withPages(given: Given = {}) {
  const on = await searchedFor(given);
  await on.workspace(agreeToSite(SITE));
  return on;
}
