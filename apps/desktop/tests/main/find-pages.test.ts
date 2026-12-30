// Which pages the answer of a web search names (ARCHITECTURE §6.6): only those one of its searches
// listed, letter for letter. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { test } from "node:test";
import { answeredPages } from "../../src/main/find-pages.ts";

const page = (name: string) => ({
  address: `https://${name}.example.com/jobs`,
  title: `Jobs at ${name}`,
  why: "Lists 12 jobs in Berlin",
});
const listed = (...names: readonly string[]) => names.map((name) => page(name).address);
const answer = (...pages: readonly object[]) => JSON.stringify(pages);

void test("each page a search listed is kept, in the agent's order, with its title and line", () => {
  const said = answer(page("orchard"), page("kestrel"));
  const pages = [page("orchard"), page("kestrel")];
  assert.deepEqual(answeredPages(said, listed("kestrel", "orchard")), { pages });
  // An agent may put a fence or a few words around its list.
  const fenced = `Here it is:\n\`\`\`json\n${said}\n\`\`\``;
  assert.deepEqual(answeredPages(fenced, listed("kestrel", "orchard")), { pages });
});

void test("a page no search listed is dropped, however close its address is", () => {
  const { address } = page("kestrel");
  for (const wrong of [
    `${address}/`,
    `${address}?q=maps`,
    address.replace("https", "http"),
    address.replace("kestrel", "Kestrel"),
    "https://made-up.example.net/jobs",
  ]) {
    const said = answer({ ...page("kestrel"), address: wrong });
    assert.deepEqual(answeredPages(said, [address]), { none: "noPages" });
  }
});

void test("a page the tab may not open, or whose list nobody may read, is dropped", () => {
  for (const address of [
    "file:///Users/rana/cv.pdf",
    "javascript:alert(1)",
    "https://rana:secret@kestrel.example.com/jobs",
    "https://social.example.com/messages/12",
    `https://kestrel.example.com/${"a".repeat(3000)}`,
  ])
    assert.deepEqual(answeredPages(answer({ ...page("kestrel"), address }), [address]), {
      none: "noPages",
    });
});

void test("six pages at most, each once, and words of any length on one line", () => {
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  const said = answer(page("a"), ...names.map(page));
  const got = answeredPages(said, listed(...names));
  assert.ok("pages" in got);
  assert.deepEqual(got.pages, names.slice(0, 6).map(page));
  const long = { ...page("a"), title: "", why: `Jobs\n in  Berlin ${"x".repeat(500)}` };
  const [kept] = Object.values(answeredPages(answer(long), listed("a"))).flat();
  assert.ok(typeof kept === "object");
  assert.equal(kept.title, "a.example.com");
  assert.match(kept.why, /^Jobs in Berlin x+$/);
  assert.equal(kept.why.length, 200);
});

void test("words around the list, with brackets of their own, cost no page", () => {
  const said = answer(page("orchard"), page("kestrel"));
  const pages = [page("orchard"), page("kestrel")];
  const found = listed("kestrel", "orchard");
  const source = `Sources: - [Jobs](${page("orchard").address})`;
  for (const words of [
    `${said}\n\n${source}`,
    `I searched [twice] and found:\n${said}`,
    `{"pages": ${said}}`,
    said.replace("},{", "},\n{") + " ]",
  ])
    assert.deepEqual(answeredPages(words, found), { pages }, words);
});

void test("a broken entry is left out alone, and one with no line shows without it", () => {
  const { why: _why, ...bare } = page("orchard");
  const { address: _address, ...lost } = page("saffron");
  const words = `[${JSON.stringify(bare)}, {"address": oops}, ${JSON.stringify(lost)}, ${JSON.stringify({ ...page("kestrel"), why: null })}, {"address": "https://cut`;
  assert.deepEqual(answeredPages(words, listed("orchard", "kestrel", "saffron")), {
    pages: [
      { ...bare, why: "" },
      { ...page("kestrel"), why: "" },
    ],
  });
  const titled = { address: page("kestrel").address, title: 'A "quoted" } title', why: "" };
  assert.deepEqual(answeredPages(answer(titled), listed("kestrel")), { pages: [titled] });
});

void test("an empty list, words with no list and a broken one name no page", () => {
  for (const said of ["[]", "I found none.", '[{"address": 5}]', "[{", "", undefined])
    assert.deepEqual(answeredPages(said, listed("kestrel")), { none: "noPages" });
  // With nothing listed the search itself gave nothing, whatever the agent says.
  assert.deepEqual(answeredPages(answer(page("kestrel")), []), { none: "noResults" });
});

void test("a page on a site an organisation keeps the agent off is dropped", (t) => {
  t.after(() => keepOffSites([]));
  keepOffSites(["kestrel.example.com"]);
  const said = answer(page("kestrel"), page("orchard"));
  assert.deepEqual(answeredPages(said, listed("kestrel", "orchard")), { pages: [page("orchard")] });
});
