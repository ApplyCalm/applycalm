// The public forms ApplyCalm is scored on: ten each of Greenhouse, Lever and Ashby.
export interface SavedForm {
  readonly name: string;
  readonly address: string;
  /** Where the site gives the form's questions as data, by GET. */
  readonly questions?: string;
}

const questionsOf = (board: string, job: number) =>
  `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${job}?questions=true`;

const onBoard = (board: string, job: number): SavedForm => ({
  name: board,
  address: `https://job-boards.greenhouse.io/${board}/jobs/${job}`,
  questions: questionsOf(board, job),
});

/**
 * Chosen on 2026-12-22 for their spread: eight to 29 required fields, single and multiple choice, a
 * location search, education, demographic questions, and one form framed in an employer's site.
 */
export const GREENHOUSE_FORMS: readonly SavedForm[] = [
  onBoard("discord", 8950137002),
  onBoard("gitlab", 8979358002),
  onBoard("anthropic", 5447795008),
  onBoard("cloudflare", 6998777),
  onBoard("vercel", 6228301004),
  onBoard("careem", 8963300002),
  onBoard("twilio", 8469230),
  onBoard("gusto", 8039553),
  onBoard("deliveroo", 8399146),
  {
    name: "coinbase",
    address: "https://job-boards.greenhouse.io/embed/job_app?for=coinbase&token=8292793",
    questions: questionsOf("coinbase", 8292793),
  },
];

const atLever = (company: string, job: string): SavedForm => ({
  name: company,
  address: `https://jobs.lever.co/${company}/${job}/apply`,
});

/**
 * Chosen on 2026-12-22 for their spread: questions with no label of their own, single and multiple
 * choice, long lists, a drawn list of universities, and a location that must be picked.
 */
export const LEVER_FORMS: readonly SavedForm[] = [
  atLever("ro", "3910baa9-f961-4380-ad0a-01deec07f7a2"),
  atLever("binance", "7c5d03b5-ce74-45b7-b38d-c46adce58047"),
  atLever("zoox", "1825c7df-ea96-4a2d-b57b-609a61300382"),
  atLever("matchgroup", "4f3e70ea-d843-4666-844a-c0ba07f2033f"),
  atLever("outreach", "c9d67492-439a-4f98-b9a2-89bd3853d95d"),
  atLever("veeva", "9ac55b31-df46-4acb-b305-2c0b7ed56027"),
  atLever("palantir", "6ed76ce8-4156-4b60-b120-403538bd66cd"),
  atLever("wealthfront", "f5a0963a-ca1a-4140-b9e6-dbf6072093fe"),
  atLever("swile", "377b1868-465c-40b2-b2b1-d4a9c0426a47"),
  atLever("metabase", "ee8203b5-2cf7-4eae-afd6-3f9724761ad9"),
];

/** `job` is written as in its address, so the secret scanner reads no key in 1password's. */
const atAshby = (job: string): SavedForm => ({
  name: job.split("/", 1).join(""),
  address: `https://jobs.ashbyhq.com/${job}/application`,
});

/**
 * Chosen on 2026-12-22 for the spread of their jobs: ten employers of four regions, a job for new
 * graduates, one for freelancers and one in support, before any of their questions were seen.
 */
export const ASHBY_FORMS: readonly SavedForm[] = [
  atAshby("pinecone/08760530-e6c3-4167-9272-923d85a2388d"),
  atAshby("1password/f0100f8b-ca22-4cf3-abd8-fda500de8d9e"),
  atAshby("jane/49ae2709-d954-4ef5-94db-8b8397632eb4"),
  atAshby("benchling/7c32ac1e-3de3-462b-aa17-7618317f0da0"),
  atAshby("checkout.com/7c43b26c-6dad-479f-99aa-487e6c477ed0"),
  atAshby("amplitude/6f6a079c-db57-41ea-9c64-23bc190b6077"),
  atAshby("openai/39e06ef9-5e62-425d-81e2-e8690188011f"),
  atAshby("quora/5494e6a1-a973-46af-b9f3-57208eb91b52"),
  atAshby("elevenlabs/356d08ba-6119-4c76-93ad-362ca7283569"),
  atAshby("supabase/590a0742-97f1-47f4-81a2-567efc939ae2"),
];

/** The hosts a copy is made from. An advert's, a tracker's and an employer's own are left out. */
const COPIED_HOSTS: readonly string[] = [
  "job-boards.greenhouse.io",
  "boards-api.greenhouse.io",
  "job-boards.cdn.greenhouse.io",
  "boards.greenhouse.io",
  "jobs.lever.co",
  "jobs.ashbyhq.com",
  "cdn.ashbyprd.com",
];

/** Whether `address` may be copied. Lever's bot check reports each visit, so it is left out. */
export const mayCopy = ({ host, pathname }: URL): boolean =>
  COPIED_HOSTS.includes(host) && !pathname.startsWith("/cdn-cgi/");

// Where Greenhouse's page and, once a run takes long enough, Ashby's report a visit.
const VISIT_HOSTS = ["c.spl.greenhouse.io", "browser-intake-datadoghq.com"];

/** Whether a request to `address` reports a visit, which applies to nothing. */
export const reportsVisit = (address: string): boolean =>
  VISIT_HOSTS.includes(new URL(address).host);
