// What an agent is given of a page with a list of jobs (ARCHITECTURE §6.6): the words of its main
// part, its links by number, and each job's own words. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage, says } from "../src/listed-page.ts";

const PAGE = "https://jobs.example.com/search?q=maps";
const at = (path: string) => `https://jobs.example.com${path}`;

const TREE = [
  "- generic [ref=e1]:",
  "  - banner [ref=e2]:",
  '    - link "Messages 3" [ref=e3] [cursor=pointer]:',
  "      - /url: /messages",
  "  - main [ref=e4]:",
  '    - heading "310 map jobs" [level=1] [ref=e5]',
  "    - list [ref=e6]:",
  "      - listitem [ref=e7]:",
  '        - link "Frontend Engineer, Maps" [ref=e8] [cursor=pointer]:',
  "          - /url: /job/1?trk=list",
  "          - generic [ref=e9]: Frontend Engineer, Maps",
  "        - generic [ref=e10]: Kestrel Maps",
  "        - text: Berlin · €72,000",
  "      - listitem [ref=e11]:",
  "        - 'link \"Job #12: مهندس واجهات\" [ref=e12] [cursor=pointer]':",
  "          - /url: /job/2",
  "        - generic [ref=e13]: دار الخرائط",
  '        - link "دار الخرائط" [ref=e14]:',
  "          - /url: /company/dar",
  '        - button "Save" [ref=e15]',
  '    - textbox "Search" [ref=e16]: my private words',
  "  - complementary [ref=e17]:",
  "    - generic [ref=e18]: Rana wrote to you",
].join("\n");
const LINKS = new Map([
  ["e3", at("/messages")],
  ["e8", at("/job/1?trk=list")],
  ["e12", at("/job/2")],
  ["e14", at("/company/dar")],
]);
const read = (tree = TREE, links = LINKS, had: readonly string[] = []) =>
  listedPage({ address: PAGE, tree }, links, new Set(had));

void test("the agent gets the main part's words and the number of each link", () => {
  assert.equal(
    read().text,
    [
      "# 310 map jobs",
      "- [1] Frontend Engineer, Maps",
      "  Kestrel Maps",
      "  Berlin · €72,000",
      "- [2] Job #12: مهندس واجهات",
      "  دار الخرائط",
      "  [3] دار الخرائط",
      "  (button) Save",
    ].join("\n"),
  );
});

void test("nothing outside the main part and nothing a person typed is in it", () => {
  const { text } = read();
  for (const words of ["Messages", "Rana wrote", "private words", "/url", "https"])
    assert.ok(!text.includes(words), words);
});

void test("a page with no main part gives what is left without its bars, chats and dialogs", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - navigation [ref=e2]:",
    '    - link "Your network" [ref=e3]',
    '  - link "Map Editor" [ref=e4]',
    "  - log [ref=e5]: Hello Rana",
    '  - dialog "Chat" [ref=e6]:',
    "    - text: A message for you",
  ].join("\n");
  assert.equal(read(tree, new Map([["e4", at("/job/4")]])).text, "[1] Map Editor");
});

void test("a link's address is the page's own", () => {
  const page = read();
  assert.equal(page.address(1), at("/job/1?trk=list"));
  assert.equal(page.address(2), at("/job/2"));
  assert.equal(page.address(9), undefined);
});

void test("a link that leads nowhere else, or off the web, has no number", () => {
  const tree = [
    '- link "Back to top" [ref=e1]',
    '- link "Write to us" [ref=e2]',
    '- link "Map Editor" [ref=e3]',
  ].join("\n");
  const links = new Map([
    ["e1", `${PAGE}#top`],
    ["e2", "mailto:jobs@example.com"],
    ["e3", at("/job/4")],
  ]);
  assert.equal(read(tree, links).text, ["Back to top", "Write to us", "[1] Map Editor"].join("\n"));
});

void test("each job's words are its own row's, and never the next one's", () => {
  const words = read().wordsOf([1, 2]);
  assert.equal(words.get(1), "Frontend Engineer, Maps Kestrel Maps Berlin · €72,000");
  assert.equal(words.get(2), "Job #12: مهندس واجهات دار الخرائط دار الخرائط Save");
});

void test("a list with no rows gives each job the lines up to the next heading", () => {
  const tree = [
    "- main [ref=e1]:",
    '  - heading "Map Editor" [level=3] [ref=e2]:',
    '    - link "Map Editor" [ref=e3]',
    "  - paragraph [ref=e4]: Leeds, €40,000",
    '  - heading "Map Tester" [level=3] [ref=e5]:',
    '    - link "Map Tester" [ref=e6]',
    "  - paragraph [ref=e7]: Cairo",
  ].join("\n");
  const links = new Map([
    ["e3", at("/job/1")],
    ["e6", at("/job/2")],
  ]);
  const words = read(tree, links).wordsOf([1, 2]);
  assert.equal(words.get(1), "Map Editor Leeds, €40,000");
  assert.equal(words.get(2), "Map Tester Cairo");
});

const row = (job: number) => [
  `  - listitem [ref=e${job}0]:`,
  `    - link "Job ${job}" [ref=e${job}]`,
  `    - text: Town ${job}`,
];

/** A list of `many` jobs, of which the search `had` some already. */
const longList = (many: number, had: number) => {
  const jobs = Array.from({ length: many }, (_none, each) => each + 1);
  const tree = [
    "- main [ref=m1]:",
    '  - heading "All jobs" [level=1] [ref=m2]',
    '  - link "About us" [ref=m3]',
    ...jobs.flatMap(row),
  ].join("\n");
  const links = new Map(jobs.map((each) => [`e${each}`, at(`/job/${each}`)]));
  const known = jobs.slice(0, had).map((each) => at(`/job/${each}`));
  return read(tree, links.set("m3", at("/about")), known);
};
const upTo = (last: number) =>
  new Set(Array.from({ length: last }, (_none, each) => at(`/job/${each + 1}`)));

void test("a job past the forty the agent gave does not lend its words to the last one", () => {
  const forty = Array.from({ length: 40 }, (_none, each) => each + 2);
  assert.equal(longList(100, 0).wordsOf(forty).get(41), "Job 40 Town 40");
});

void test("the jobs a search has already stand in the text no more, and the next ones do", () => {
  const next = longList(100, 40);
  assert.doesNotMatch(next.text, /\bJob (?:1|40)\b|\bTown (?:1|40)\b/);
  assert.match(next.text, /^# All jobs\n\[1\] About us\n- \[42\] Job 41\n {2}Town 41\n/);
  assert.equal(next.address(42), at("/job/41"));
  assert.equal(next.wordsOf([42]).get(42), "Job 41 Town 41");
});

void test("a page tells how many of its jobs were read and how many like them were not", () => {
  assert.deepEqual(longList(100, 0).standing(upTo(40)), { read: 40, left: 60 });
  assert.deepEqual(longList(100, 40).standing(upTo(80)), { read: 80, left: 20 });
  assert.deepEqual(longList(3, 0).standing(new Set()), { read: 0, left: 0 });
});

/** Cards of plain boxes, as many sites draw them, each with the links of its paths. */
const cards = (...jobs: readonly (readonly string[])[]) => {
  const links = new Map<string, string>();
  const card = (paths: readonly string[], place: number) => [
    `  - generic [ref=c${place}]:`,
    ...paths.map((path, each) => {
      links.set(`l${place}${each}`, `https://jobs.example.com${path}`);
      return `    - link "${each === 0 ? "Job" : "Company"} ${place}" [ref=l${place}${each}]`;
    }),
    `    - generic [ref=t${place}]: Town ${place}`,
  ];
  return read(["- main [ref=m1]:", ...jobs.flatMap(card)].join("\n"), links);
};

void test("a job picked alone from cards of plain boxes keeps to its own card", () => {
  assert.equal(cards(["/job/1"], ["/job/2"], ["/job/3"]).wordsOf([2]).get(2), "Job 1 Town 1");
  // Its company's page is a part of its card, and so is another employer's job no part of it.
  const mixed = cards(["/acme/jobs/7", "/company/acme"], ["/birch/jobs/8", "/company/birch"]);
  assert.equal(mixed.wordsOf([1]).get(1), "Job 0 Company 0 Town 0");
  const named = cards(["/jobs/map-editor"], ["/jobs/map-tester"]);
  assert.equal(named.wordsOf([1]).get(1), "Job 0 Town 0");
});

void test("the only job of a page keeps to its own words", () => {
  const links = new Map([["e3", at("/job/1")]]);
  const page = (...lines: string[]) =>
    read(
      ["- main [ref=e1]:", '  - heading "Work with us" [level=1] [ref=e2]', ...lines].join("\n"),
      links,
    )
      .wordsOf([1])
      .get(1);
  const about = ['  - heading "About us" [level=2] [ref=e8]', "  - text: Remote since 2019"];
  const link = '- link "Map Editor" [ref=e3]';
  assert.equal(page(`  ${link}`, "  - text: Leeds", ...about), "Map Editor Leeds");
  const box = ["  - generic [ref=e4]:", `    ${link}`, "    - text: Leeds"];
  assert.equal(page(...box, ...about), "Map Editor Leeds");
  const item = [
    "  - list [ref=e5]:",
    "    - listitem [ref=e6]:",
    `      ${link}`,
    '      - heading "Kestrel Maps" [level=4] [ref=e7]',
    "      - text: Leeds",
  ];
  assert.equal(page(...item, ...about), "Map Editor Kestrel Maps Leeds");
});

void test("a page's words are said whatever its spaces, marks and letter case", () => {
  const words = "Frontend Engineer  Kestrel Maps · Berlin · Pays €72,000 مُهندس";
  assert.ok(says(words, "frontend engineer"));
  assert.ok(says(words, "Kestrel Maps, Berlin"));
  assert.ok(says(words, "72,000"));
  assert.ok(says(words, "مهندس"));
  assert.ok(!says(words, "82,000"));
  assert.ok(!says(words, "Senior Engineer"));
  // A letter or two stand in other words of any page.
  for (const part of ["a", "ma", "72", "م"]) assert.equal(says(words, part), part === "72", part);
  assert.ok(says("東京で働く", "東京"));
  assert.ok(!says("東京で働く", "京"));
  assert.ok(!says("東京𠮷野町", "𠮷"));
  assert.ok(says("東京𠮷野町", "𠮷野"));
  // Marks alone say nothing, so they prove nothing.
  assert.ok(!says(words, "…"));
});

void test("a number or a Latin word is said only where it starts and ends", () => {
  const words = "Senior JavaScript Developer · €182,000 · ¥1,282,000 · 72,000EUR · C1 · React18";
  for (const part of ["82,000", "Java", "Script", "282,000", "2,000", "C", "Develop"])
    assert.ok(!says(words, part), part);
  for (const part of ["182,000", "1,282,000", "JavaScript", "72,000", "C1", "React", "72.000 EUR"])
    assert.ok(says(words, part), part);
  // An Arabic "and" is written with the word after it.
  assert.ok(says("خبرة في React وTypeScript وUI", "TypeScript"));
  assert.ok(says("خبرة في React وTypeScript وUI", "UI"));
  assert.ok(!says("خبرة في React وTypeScript وUI", "Type"));
});

void test("a digit outside the basic plane belongs to the number on either side", () => {
  assert.equal(says("1234𐒠", "1234"), false);
  assert.equal(says("𐒠1234", "1234"), false);
  assert.equal(says("9𐒠1234", "𐒠1234"), false);
  assert.equal(says("𐒠1234 USD", "𐒠1234"), true);
});

void test("two lines fit exactly when the newline between them takes the last place", () => {
  const lines = ["a".repeat(30_000), "b".repeat(29_999)];
  const page = read(lines.map((line) => `- text: ${line}`).join("\n"), new Map());
  assert.equal(page.cut, false);
  assert.equal(page.text, lines.join("\n"));
});

void test("a very long page is cut at a line, and says so", () => {
  const kept = Array.from(
    { length: 3000 },
    (_, index) => `Line number ${String(index).padStart(7, "0")}`,
  );
  const omitted = "Line number 0003000";
  const tree = [...kept, omitted].map((line) => `- text: ${line}`).join("\n");
  const page = read(tree, new Map());
  assert.ok(page.cut);
  assert.equal(page.text, kept.join("\n"));
  assert.equal(page.text.includes(omitted), false);
  assert.ok(page.text.length <= 60_000);
  assert.match(page.text, /Line number \d+$/);
  assert.equal(read().cut, false);
});
