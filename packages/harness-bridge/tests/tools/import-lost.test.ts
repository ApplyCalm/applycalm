// What the second proposal of an import lost of the first. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lostFrom } from "../../src/tools/import-lost.ts";
import type { ImportProposal, ProposedEntry } from "../../src/tools/import.ts";

const [A, B, C] = ["rana-support.pdf", "rana-shop.pdf", "رنا-دعم.docx"];

const job = (id: string, fields: Partial<ProposedEntry> = {}): ProposedEntry => ({
  id,
  type: "role",
  org: "Orchard Lane",
  title: "Analyst",
  startDate: "2020",
  endDate: "2021",
  bullets: [],
  skills: [],
  files: [A],
  ...fields,
});

/** The same job where its file gives the end alone. */
const ended = (id: string, endDate: string, files: readonly string[]) =>
  job(id, { startDate: null, endDate, files });

/** A proposal with a CV for each file of `cvs`, which lists these ids. */
const gives = (
  cvs: Readonly<Record<string, readonly string[]>>,
  entries: readonly ProposedEntry[],
): ImportProposal => ({
  cvs: Object.entries(cvs).map(([file, entryIds]) => ({
    file,
    name: file,
    language: "en",
    title: "",
    summary: "",
    contact: { fullName: null, email: null, phone: null, location: null, links: [] },
    entryIds,
  })),
  entries,
});

void test("an id given to a project of no organisation lost the first one", () => {
  const first = job("tiles", { type: "project", org: "", title: "Map tiles" });
  const again = (title: string) => gives({ [A]: ["tiles"], [B]: [] }, [{ ...first, title }]);
  assert.deepEqual(lostFrom(gives({ [A]: ["tiles"] }, [first]), again("Personal blog")), ["tiles"]);
  assert.deepEqual(lostFrom(gives({ [A]: ["tiles"] }, [first]), again("map tiles")), []);
});

for (const [what, second] of [
  ["a job at another place, of one title and year", { org: "Waypost Cinema" }],
  ["another time at one place, begun in one year", { endDate: "2020" }],
  ["another time at one place, each known by its end", { startDate: null, endDate: "2011" }],
] as const)
  void test(`two jobs of a file need two, whichever id is left: ${what}`, () => {
    const start = "startDate" in second ? { startDate: null } : {};
    const [one, other] = [job("one", start), job("other", second)];
    for (const entries of [
      [one, other],
      [other, one],
    ]) {
      const earlier = gives({ [A]: ["one", "other"] }, entries);
      const now = (kept: readonly ProposedEntry[]) =>
        lostFrom(earlier, gives({ [A]: kept.map(({ id }) => id), [B]: [] }, kept));
      assert.deepEqual(now([other]), ["one"]);
      assert.deepEqual(now([{ ...other, id: "one" }]), ["one"]);
      assert.deepEqual(now([one]), ["other"]);
      assert.deepEqual(now([{ ...one, id: "new" }]), ["other"]);
      // A month added to the end of the one that stays, beside a job that is no part of them.
      const monthly = { ...one, endDate: "2021-03" };
      assert.deepEqual(now([monthly, job("mill", { org: "Mill Studio" })]), ["other"]);
      assert.deepEqual(now([monthly, { ...other, id: "new" }]), []);
    }
  });

void test("a job known by its end alone is not one of another year, in its file or in two", () => {
  const early = ended("early", "2011", [A]);
  const swapped = gives({ [A]: ["new"], [B]: [] }, [ended("new", "2022", [A])]);
  assert.deepEqual(lostFrom(gives({ [A]: ["early"] }, [early]), swapped), ["early"]);
  const underId = gives({ [A]: ["early"], [B]: [] }, [ended("early", "2022", [A])]);
  assert.deepEqual(lostFrom(gives({ [A]: ["early"] }, [early]), underId), ["early"]);
  const both = gives({ [A]: ["early"], [B]: ["late"] }, [early, ended("late", "2022", [B])]);
  const merged = gives({ [A]: ["late"], [B]: ["late"], [C]: [] }, [ended("late", "2022", [A, B])]);
  assert.deepEqual(lostFrom(both, merged), ["early"]);
  // Nor does one with no date, or with both of them, stand for the two.
  const joinedAt = (startDate: string | null, endDate: string | null) => {
    const one = job("early", { startDate, endDate, files: [A, B] });
    return lostFrom(both, gives({ [A]: ["early"], [B]: ["early"], [C]: [] }, [one]));
  };
  assert.deepEqual(joinedAt(null, null), ["late"]);
  // The end says more of which one it is than the id.
  assert.deepEqual(joinedAt("2011", "2022"), ["early"]);
  // A start found later leaves it the same job.
  const started = gives({ [A]: ["early"], [B]: [] }, [job("early", { endDate: "2011" })]);
  assert.deepEqual(lostFrom(gives({ [A]: ["early"] }, [early]), started), []);
});

void test("contracts that began together but ended apart need separate entries across files", () => {
  const one = job("one", { endDate: "2020" });
  const two = job("two", { files: [B] });
  const earlier = gives({ [A]: ["one"], [B]: ["two"] }, [one, two]);
  const merged = (entry: ProposedEntry) =>
    gives({ [A]: [entry.id], [B]: [entry.id], [C]: [] }, [{ ...entry, files: [A, B] }]);
  assert.deepEqual(lostFrom(earlier, merged(one)), ["two"]);
  assert.deepEqual(lostFrom(earlier, merged(two)), ["one"]);
  assert.deepEqual(lostFrom(earlier, merged({ ...one, endDate: null })), ["two"]);
});

void test("two files that share a job can give it once, under any id", () => {
  const earlier = gives({ [A]: ["one"], [B]: ["two"] }, [job("one"), job("two", { files: [B] })]);
  const merged = job("both", { files: [A, B, C] });
  const cvs = { [A]: ["both"], [B]: ["both"], [C]: ["both"] };
  assert.deepEqual(lostFrom(earlier, gives(cvs, [merged])), []);
  // A job of the second file is none of the first, though its id says so.
  const shop = gives({ [A]: ["one"], [B]: ["two"] }, [
    job("one"),
    job("two", { org: "Waypost Cinema", files: [B] }),
  ]);
  const swapped = job("one", { org: "Waypost Cinema", files: [A, B] });
  const lost = lostFrom(shop, gives({ [A]: ["one"], [B]: ["one"], [C]: [] }, [swapped]));
  assert.deepEqual(lost, ["one"]);
});

void test("a job stays with each file it was found in, also one that had no CV yet", () => {
  const earlier = gives({ [A]: ["one"] }, [job("one", { files: [A, B] })]);
  const later = (files: readonly string[], ofB: readonly string[]) =>
    lostFrom(earlier, gives({ [A]: ["one"], [B]: ofB }, [job("one", { files })]));
  assert.deepEqual(later([A], []), ["one"]);
  // Either link holds it (ARCHITECTURE §7).
  assert.deepEqual(later([A, B], []), []);
  assert.deepEqual(later([A], ["one"]), []);
  // The CV that listed it has to list it again.
  const unlisted = gives({ [A]: [], [B]: ["one"] }, [job("one", { files: [A, B] })]);
  assert.deepEqual(lostFrom(earlier, unlisted), ["one"]);
});

for (const [what, first, second] of [
  ["with a month in one", { startDate: "2020" }, { startDate: "2020-03" }],
  ["with a month at the end in one", { endDate: "2021" }, { endDate: "2021-03" }],
  ["with an end missing in one", { endDate: null }, { endDate: "2021" }],
  [
    "with its end alone in one",
    { startDate: null, endDate: "2020" },
    { startDate: "2020", endDate: "2021" },
  ],
] as const)
  void test(`a job two files share is one again under each id and date: ${what}`, () => {
    const [one, two] = [job("one", first), job("two", { ...second, files: [B] })];
    const earlier = gives({ [A]: ["one"], [B]: ["two"] }, [one, two]);
    for (const dates of [first, second])
      for (const id of ["one", "two", "both"]) {
        const merged = job(id, { ...dates, files: [A, B] });
        assert.deepEqual(lostFrom(earlier, gives({ [A]: [id], [B]: [id], [C]: [] }, [merged])), []);
      }
    // In one file they are two jobs, and one of them is lost.
    const inOne = gives({ [A]: ["one", "two"] }, [one, { ...two, files: [A] }]);
    const kept = gives({ [A]: ["two"], [B]: [] }, [{ ...two, files: [A] }]);
    assert.deepEqual(lostFrom(inOne, kept), ["one"]);
  });

void test("two jobs of two files are found again in any order, each in its own file", () => {
  const earlier = gives({ [A]: ["one"], [B]: ["two"] }, [
    ended("one", "2011-01", [A]),
    ended("two", "2011-11", [B]),
  ]);
  const again = [ended("new", "2011-01", [A]), ended("newer", "2011", [B])];
  for (const entries of [again, again.toReversed()]) {
    const later = gives({ [A]: ["new"], [B]: ["newer"], [C]: [] }, entries);
    assert.deepEqual(lostFrom(earlier, later), []);
  }
});

void test("a job gives its place to one that has no other, in each file", () => {
  // Either stands for the job with no month. Only the first stands for the one of March.
  const earlier = gives({ [A]: ["any", "march"] }, [
    job("any", { startDate: "2020" }),
    job("march", { startDate: "2020-03", endDate: null }),
  ]);
  const again = [job("a", { startDate: "2020-03" }), job("b", { startDate: "2020-07" })];
  for (const entries of [again, again.toReversed()])
    assert.deepEqual(lostFrom(earlier, gives({ [A]: ["a", "b"], [B]: [] }, entries)), []);
});

void test("a job is found again when only the spaces of its names were put right", () => {
  const spaced = job("cinema", { org: "Waypost  Cinema ", title: " Head\u00a0analyst" });
  const tidy = { org: "Waypost Cinema", title: "Head analyst" };
  const lostAs = (id: string, fields: Partial<ProposedEntry>) =>
    lostFrom(
      gives({ [A]: ["cinema"] }, [spaced]),
      gives({ [A]: [id], [B]: [] }, [job(id, fields)]),
    );
  assert.deepEqual(lostAs("revised", tidy), []);
  assert.deepEqual(lostAs("cinema", tidy), []);
  // Another employer, another time or a name run into one stays another job.
  assert.deepEqual(lostAs("revised", { ...tidy, org: "Waypost Films" }), ["cinema"]);
  assert.deepEqual(lostAs("revised", { ...tidy, org: "WaypostCinema" }), ["cinema"]);
  assert.deepEqual(lostAs("revised", { ...tidy, startDate: "2015", endDate: "2016" }), ["cinema"]);
});

void test("a large proposal in many files is compared with little work for each pair", () => {
  let reads = 0;
  const counted = (entry: ProposedEntry) =>
    new Proxy(entry, {
      get(target, key, receiver) {
        reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
  const files = Array.from({ length: 10 }, (_, at) => `cv-${String(at)}.pdf`);
  const all = (name: string, count: number) => {
    const mine = Array.from({ length: count }, (_, at) => `${name}${String(at)}`);
    const entries = mine.map((id) => counted(job(id, { files })));
    return gives(Object.fromEntries(files.map((file) => [file, mine])), entries);
  };
  assert.deepEqual(lostFrom(all("old", 100), all("new", 100)), []);
  assert.equal(lostFrom(all("old", 100), all("new", 50)).length, 50);
  // It read 90 million times, and took minutes at the most entries a tool takes, when each file
  // went again through the pairs tried in vain.
  assert.ok(reads < 10_000_000, `${String(reads)} reads`);
});
