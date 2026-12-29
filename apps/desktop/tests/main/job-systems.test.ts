// The systems whose public job feed the scout reads (ARCHITECTURE §6.4): which address names which
// employer, where its feed is, and which jobs of a feed count. The feeds are made up in the shape
// each system documents (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Board,
  boardAt,
  feedOf,
  jobAt,
  jobPage,
  jobsIn,
  nameOf,
} from "../../src/main/job-systems.ts";

const ORCHARD = { system: "greenhouse", board: "orchardlane" } as const;
const MILLPOND = { system: "lever", board: "millpond" } as const;
const KESTREL = { system: "ashby", board: "Kestrel Maps" } as const;

/** The jobs of a feed that is not too long. */
function readsIn(board: Board, answer: string) {
  const jobs = jobsIn(board, answer);
  assert.ok(jobs !== "tooLong");
  return jobs;
}

void test("an employer's list, a job and an application form name the employer", () => {
  const named = [
    ["https://boards.greenhouse.io/orchardlane", ORCHARD],
    ["job-boards.greenhouse.io/orchardlane/jobs/4011?gh_src=x#app", ORCHARD],
    ["https://boards.greenhouse.io/embed/job_board?for=orchardlane", ORCHARD],
    ["https://boards.greenhouse.io/embed/job_app?for=orchardlane&token=4011", ORCHARD],
    ["http://jobs.lever.co/millpond/", MILLPOND],
    ["https://jobs.lever.co/millpond/0f3a-1/apply", MILLPOND],
    ["https://jobs.eu.lever.co/millpond", { system: "lever-eu", board: "millpond" }],
    ["https://jobs.ashbyhq.com/Kestrel%20Maps/8c1d-2/application", KESTREL],
  ] as const;
  for (const [address, board] of named) assert.deepEqual(boardAt(address), board, address);
});

void test("no other address names one: a board, a lookalike or a page with no employer", () => {
  for (const address of [
    "",
    "orchard lane",
    "https://www.linkedin.com/company/orchardlane/jobs",
    "https://uk.indeed.com/cmp/orchardlane",
    "https://careers.orchardlane.example/jobs",
    "https://boards.greenhouse.io.example.com/orchardlane",
    "https://boards.greenhouse.io:8443/orchardlane",
    "https://user:secret@boards.greenhouse.io/orchardlane",
    "https://boards.greenhouse.io/",
    "https://boards.greenhouse.io/embed/job_board",
    "https://boards.greenhouse.io/orchard%2Flane",
    "https://jobs.ashbyhq.com/%2e%2e%2Fv1",
    "https://jobs.ashbyhq.com/%E0%A4%A",
    "file:///boards.greenhouse.io/orchardlane",
  ])
    assert.equal(boardAt(address), undefined, address);
});

void test("each feed is the public one its system documents, with the employer's name encoded", () => {
  assert.equal(feedOf(ORCHARD), "https://boards-api.greenhouse.io/v1/boards/orchardlane/jobs");
  assert.equal(feedOf(MILLPOND), "https://api.lever.co/v0/postings/millpond?mode=json");
  assert.equal(
    feedOf({ system: "lever-eu", board: "millpond" }),
    "https://api.eu.lever.co/v0/postings/millpond?mode=json",
  );
  assert.equal(feedOf(KESTREL), "https://api.ashbyhq.com/posting-api/job-board/Kestrel%20Maps");
});

void test("a job opens on its employer's page of the system, which the app builds itself", () => {
  assert.equal(jobPage(ORCHARD, "4011"), "https://boards.greenhouse.io/orchardlane/jobs/4011");
  assert.equal(jobPage(MILLPOND, "0f3a-1"), "https://jobs.lever.co/millpond/0f3a-1");
  assert.equal(jobPage(KESTREL, "8c1d-2"), "https://jobs.ashbyhq.com/Kestrel%20Maps/8c1d-2");
});

const greenhouse = (job: { readonly id?: number | string; readonly [key: string]: unknown }) => ({
  id: 4011,
  internal_job_id: 90,
  title: "Garden Planner",
  location: { name: "Leeds" },
  absolute_url: `https://boards.greenhouse.io/orchardlane/jobs/${String(job.id ?? 4011)}`,
  ...job,
});

void test("Greenhouse's jobs keep their number, though the employer shows them on its own site", () => {
  const feed = {
    jobs: [
      greenhouse({}),
      greenhouse({ id: 4012, absolute_url: "http://orchardlane.example/careers?gh_jid=4012" }),
      greenhouse({ id: 4013, location: null }),
      // A way to leave a CV with no job behind it.
      greenhouse({ id: 4014, internal_job_id: null }),
      // Addresses of another employer's job, and of another job.
      greenhouse({ id: 4015, absolute_url: "https://boards.greenhouse.io/other/jobs/4015" }),
      greenhouse({ id: 4016, absolute_url: "https://boards.greenhouse.io/orchardlane/jobs/1" }),
      greenhouse({ id: "4017" }),
      greenhouse({ id: 4018, title: " " }),
    ],
  };
  assert.deepEqual(readsIn(ORCHARD, JSON.stringify(feed)), [
    { job: "4011", title: "Garden Planner", place: "Leeds" },
    { job: "4012", title: "Garden Planner", place: "Leeds" },
    { job: "4013", title: "Garden Planner", place: "" },
  ]);
});

const leverJob = (id: string, hostedUrl: string) => ({
  id,
  text: "Orchard Keeper",
  categories: { location: "York", team: "Trees" },
  hostedUrl,
});

void test("Lever's jobs must be on the employer's own page of Lever", () => {
  const feed = [
    leverJob("0f3a-1", "https://jobs.lever.co/millpond/0f3a-1"),
    leverJob("0f3a-1", "https://jobs.lever.co/millpond/0f3a-1"),
    leverJob("0f3a-2", "https://jobs.lever.co.example.com/millpond/0f3a-2"),
    leverJob("0f3a-3", "https://jobs.lever.co/other/0f3a-3"),
    leverJob("0f3a-4", "javascript:alert(1)"),
  ];
  assert.deepEqual(readsIn(MILLPOND, JSON.stringify(feed)), [
    { job: "0f3a-1", title: "Orchard Keeper", place: "York", words: "Trees" },
  ]);
});

const ashbyJob = (id: string, more: object = {}) => ({
  title: "Map Editor",
  location: "Remote",
  isListed: true,
  jobUrl: `https://jobs.ashbyhq.com/kestrel%20maps/${id}`,
  ...more,
});

void test("Ashby's jobs take their id from their page, and one kept off the list stays off", () => {
  const feed = {
    apiVersion: "1",
    jobs: [
      ashbyJob("8c1d-1"),
      ashbyJob("8c1d-2", { isListed: false }),
      ashbyJob("8c1d-3", { location: null }),
    ],
  };
  assert.deepEqual(readsIn(KESTREL, JSON.stringify(feed)), [
    { job: "8c1d-1", title: "Map Editor", place: "Remote" },
    { job: "8c1d-3", title: "Map Editor", place: "" },
  ]);
});

void test("a title loses what could hide or turn round the words beside it, and a long one is cut", () => {
  const turned = String.fromCodePoint(0x202e);
  const feed = { jobs: [greenhouse({ title: ` Garden${turned}\n\tPlanner ` })] };
  assert.equal(readsIn(ORCHARD, JSON.stringify(feed))?.[0]?.title, "Garden Planner");
  const long = { jobs: [greenhouse({ title: "م".repeat(5000) })] };
  assert.equal(readsIn(ORCHARD, JSON.stringify(long))?.[0]?.title.length, 200);
});

void test("an empty list is a list, and an answer in another shape is none", () => {
  assert.deepEqual(readsIn(ORCHARD, '{"jobs":[]}'), []);
  assert.deepEqual(readsIn(MILLPOND, "[]"), []);
  // A list whose every job the system hides is empty too.
  const prospects = { jobs: [greenhouse({ internal_job_id: null })] };
  assert.deepEqual(readsIn(ORCHARD, JSON.stringify(prospects)), []);
  const unlisted = { jobs: [ashbyJob("8c1d-1", { isListed: false })] };
  assert.deepEqual(readsIn(KESTREL, JSON.stringify(unlisted)), []);
  for (const answer of ["", "<!doctype html>", "{}", "[]", '{"jobs":{}}', '{"jobs":[{"id":1}]}'])
    assert.equal(readsIn(ORCHARD, answer), undefined, answer);
  // An employer renamed on Lever: none of the jobs is its own any more.
  const moved = [leverJob("0f3a-1", "https://jobs.lever.co/mill-pond/0f3a-1")];
  assert.equal(readsIn(MILLPOND, JSON.stringify(moved)), undefined);
});

void test("an employer reads by its board's name until the person has a better one", () => {
  assert.equal(nameOf(ORCHARD), "Orchardlane");
  assert.equal(nameOf({ system: "lever", board: "mill-pond_group" }), "Mill Pond Group");
  assert.equal(nameOf(KESTREL), "Kestrel Maps");
  assert.equal(nameOf({ system: "ashby", board: "UI labs" }), "UI labs");
});

void test("a job's page or form names the job, and a list or a page elsewhere names none", () => {
  for (const [address, job] of [
    [
      "https://job-boards.greenhouse.io/OrchardLane/jobs/4011?gh_src=x",
      { ...ORCHARD, job: "4011" },
    ],
    ["https://jobs.lever.co/millpond/0f3a-1/apply", { ...MILLPOND, job: "0f3a-1" }],
  ] as const) {
    const at = jobAt(address);
    assert.deepEqual(at && { ...at, board: at.board.toLowerCase() }, job, address);
  }
  for (const address of [
    "https://boards.greenhouse.io/orchardlane",
    "https://boards.greenhouse.io/embed/job_app?for=orchardlane&token=4011",
    "https://jobs.lever.co/millpond",
    "https://jobs.lever.co/millpond/a.b",
    "https://www.linkedin.com/jobs/view/4011",
  ])
    assert.equal(jobAt(address), undefined, address);
});

void test("Lever's list gives what a job asks for before what it says of the employer", () => {
  const job = {
    ...leverJob("0f3a-1", "https://jobs.lever.co/millpond/0f3a-1"),
    categories: { location: "York", team: "Trees", commitment: "Full-time" },
    workplaceType: "hybrid",
    salaryRange: { currency: "GBP", interval: "per-year-salary", min: 32000, max: 38000.5 },
    lists: [
      { text: "You have", content: "<li>Two years of pruning</li><li>A licence &amp; a van</li>" },
      { text: "Hidden", content: '<li style="display:none">a code word</li><script>x()</script>' },
    ],
    descriptionPlain: "Millpond grows\n\nfruit.",
  };
  assert.equal(
    readsIn(MILLPOND, JSON.stringify([job]))?.[0]?.words,
    "Trees Full-time hybrid GBP 32,000 to 38,000.5 per year salary You have: Two years of pruning A licence & a van Hidden: Millpond grows fruit.",
  );
});

void test("an odd field of Lever's or Ashby's job costs it that field alone", () => {
  const odd = {
    ...leverJob("0f3a-1", "https://jobs.lever.co/millpond/0f3a-1"),
    categories: { location: "York", team: 4, commitment: "Full-time" },
    // With no upper end.
    salaryRange: { currency: "GBP", interval: "per-year-salary", min: 32000 },
    lists: [{ text: "You have" }, { text: "You need", content: "<li>A van</li>" }],
    descriptionPlain: "Millpond grows fruit.",
  };
  assert.equal(
    readsIn(MILLPOND, JSON.stringify([odd]))?.[0]?.words,
    "Full-time You need: A van Millpond grows fruit.",
  );
  const ashby = ashbyJob("8c1d-1", { team: 7, descriptionPlain: "Edits maps." });
  assert.equal(readsIn(KESTREL, JSON.stringify({ jobs: [ashby] }))?.[0]?.words, "Edits maps.");
});

void test("a long part of a job's words leaves room for what it asks for", () => {
  const long = {
    ...leverJob("0f3a-1", "https://jobs.lever.co/millpond/0f3a-1"),
    lists: [
      { text: "You need", content: `<li>A van</li>${"<i></i>".repeat(100_000)}<li>Late</li>` },
    ],
    descriptionPlain: "Fruit. ".repeat(100_000),
  };
  const words = readsIn(MILLPOND, JSON.stringify([long]))?.[0]?.words;
  assert.equal(words?.slice(0, 35), "Trees You need: A van Fruit. Fruit.");
  assert.equal(words?.length, 3000);
});

void test("Ashby's list gives its description, and an odd one costs the job nothing", () => {
  const jobs = [
    ashbyJob("8c1d-1", {
      employmentType: "FullTime",
      workplaceType: "OnSite",
      descriptionPlain: "Edits maps. ".repeat(600),
    }),
    ashbyJob("8c1d-2", { descriptionPlain: 7 }),
  ];
  const [first, second] = readsIn(KESTREL, JSON.stringify({ jobs })) ?? [];
  assert.equal(first?.words?.slice(0, 32), "Full Time On Site Edits maps. Ed");
  assert.equal(first?.words?.length, 3000);
  assert.deepEqual(second, { job: "8c1d-2", title: "Map Editor", place: "Remote" });
});
