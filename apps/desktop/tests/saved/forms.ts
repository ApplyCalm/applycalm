// The ten public Greenhouse forms ApplyCalm is scored on, chosen on 2026-12-22 for their spread:
// eight to 29 required fields, single and multiple choice, a location search, education,
// demographic questions, and one form an employer frames in its own site.
export interface SavedForm {
  readonly name: string;
  /** The board and the job, as Greenhouse's public API names them. */
  readonly board: string;
  readonly job: number;
  readonly address: string;
}

const onBoard = (board: string, job: number): SavedForm => ({
  name: board,
  board,
  job,
  address: `https://job-boards.greenhouse.io/${board}/jobs/${job}`,
});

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
    board: "coinbase",
    job: 8292793,
    address: "https://job-boards.greenhouse.io/embed/job_app?for=coinbase&token=8292793",
  },
];

/** The hosts a copy is made from. An advert's, a tracker's and an employer's own are left out. */
export const COPIED_HOSTS: readonly string[] = [
  "job-boards.greenhouse.io",
  "boards-api.greenhouse.io",
  "job-boards.cdn.greenhouse.io",
  "boards.greenhouse.io",
];

/** Where Greenhouse's page reports a visit, before anybody applies. A request here applies to nothing. */
export const VISIT_HOST = "c.spl.greenhouse.io";

/** The questions of `form`, as Greenhouse's public API gives them. */
export const questionsOf = ({ board, job }: SavedForm) =>
  `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${job}?questions=true`;
