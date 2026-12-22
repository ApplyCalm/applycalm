// The public forms ApplyCalm is scored on: ten Greenhouse forms and ten Lever forms.
export interface SavedForm {
  readonly name: string;
  readonly address: string;
  /** Where the site gives the form's questions as data. Lever gives none, so its page is read. */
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

/** The hosts a copy is made from. An advert's, a tracker's and an employer's own are left out. */
const COPIED_HOSTS: readonly string[] = [
  "job-boards.greenhouse.io",
  "boards-api.greenhouse.io",
  "job-boards.cdn.greenhouse.io",
  "boards.greenhouse.io",
  "jobs.lever.co",
];

/** Whether `address` may be copied. Lever's bot check reports each visit, so it is left out. */
export const mayCopy = ({ host, pathname }: URL): boolean =>
  COPIED_HOSTS.includes(host) && !pathname.startsWith("/cdn-cgi/");

/** Where Greenhouse's page reports a visit, before anybody applies. A request here applies to nothing. */
export const VISIT_HOST = "c.spl.greenhouse.io";
