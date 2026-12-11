// Long made-up forms that ac_ask_user reads, and the builders of their lines (AGENTS.md, rule 8).

/** The lines of `line`, as many as fit in `length` characters. */
export const fitted = (line: (at: number) => string, length: number) =>
  Array.from({ length }, (_, at) => line(at))
    .join("\n")
    .slice(0, length)
    .replace(/\n[^\n]*$/u, "");

/** `count` lines, each `line` of its index. */
const lines = (count: number, line: (at: number) => string) =>
  Array.from({ length: count }, (_, at) => line(at)).join("\n");

/** "number" with the letters that bit `at` sets in capitals, as each form is read on its own. */
export const casesOf = (at: number) =>
  "number"
    .split("")
    .map((letter, place) => ((at >> place) & 1 ? letter.toUpperCase() : letter))
    .join("");

export const ROLES = [
  "Tell us about each role you held (title, team size, tools used). [part 1]",
  "Include: dates (from - to), the employer (name, city) and what changed [numbers welcome].",
  "Answer in under 200 words / use bullet points if you like (optional).",
];
export const CITIES = ["Austin", "Leeds", "Lyon", "Porto", "Oslo", "Dubai", "Cairo", "Amman"];
// Forms of the councils' rounds, each with a label before a colon on every line of its draft.
export const COUNCIL_FORMS = [
  {
    question: lines(
      16,
      (n) => `Role ${n} (Design / UX) - task ${n} (review / planning) - topic ${n}`,
    ),
    draft: lines(120, (n) => `Project ${n} (design): role ${n}${n < 35 ? "; tags: design" : ""}`),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at + 1}]`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `Project ${at} (${CITIES[at % 8] ?? ""}) overview`, 980),
    draft: fitted((at) => `Entry ${at} (${CITIES[at % 8] ?? ""}): yes`, 3990),
  },
];
// Forms with a star or a bracketed status on each line, as a form marks what the person must fill.
export const STATUS_FORMS = [
  {
    question: lines(
      14,
      (at) =>
        `Project ${at + 1} (optional) / Output ${at + 1} (design) - Test ${at + 1} (optional): result`,
    ),
    draft: lines(110, (at) => `Task ${at + 1} / stage ${at + 1} (optional): done`),
  },
  {
    question: fitted((at) => `Role ${at} (${CITIES[at % 8] ?? ""}) (required)`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}) (required): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `Project ${at} (${CITIES[at % 8] ?? ""}) overview *`, 1000),
    draft: fitted((at) => `Entry ${at} (${CITIES[at % 8] ?? ""}) *: yes`, 4000),
  },
  {
    question: fitted((at) => `Engineer [${at + 1}]`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}) (optional): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `مشروع ${at + 1} (${CITIES[at % 8] ?? ""}) (مطلوب)`, 1000),
    draft: fitted((at) => `مهمة ${at + 1} (${CITIES[at % 8] ?? ""}) (مطلوب): تم`, 4000),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} (${at})`, 1000),
    draft: fitted((at) => `Field ${at} (${CITIES[at % 8] ?? ""})*: value ${at * 7}`, 4000),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at}] (required)`, 1000),
    draft: fitted(
      (at) => `Field ${at} (${CITIES[at % 8] ?? ""}) (required): value ${at * 7}`,
      4000,
    ),
  },
];
const ROLES_DONE = ["designer", "lead", "editor", "tester"];
// Forms of the sixteenth round, each with a bracketed status after a name on each line.
export const NAMED_STATUS_FORMS = [
  {
    question: fitted((at) => `Role ${at + 1} (${CITIES[at % 8] ?? ""}) [t${at}] (required)`, 1000),
    draft: fitted((at) => `Job ${at + 1} (${CITIES[at % 8] ?? ""}) (required): yes`, 4000),
  },
  {
    question: fitted((at) => `Job ${at + 1} (${CITIES[at % 8] ?? ""}) [p${at}] (optional)`, 1000),
    draft: fitted((at) => `Job ${at + 1} (${CITIES[at % 8] ?? ""}) (optional): ok`, 4000),
  },
  {
    question: fitted(
      (at) => `خبرة ${at + 1} (${CITIES[at % 8] ?? ""}) [فريق ${at}] (اختياري)`,
      1000,
    ),
    draft: fitted((at) => `بند ${at + 1} (${CITIES[at % 8] ?? ""}) (اختياري): ت`, 4000),
  },
  {
    question: fitted((at) => `What did you do in project ${at + 1}? (required)`, 1000),
    draft: fitted(
      (at) =>
        `Project ${at + 1} (discovery) / ${at + 1}. Team at ${CITIES[at % 8] ?? ""} / Stage ${at} completed (design): ${ROLES_DONE[at % 4] ?? ""}`,
      4000,
    ),
  },
];
// Each its own question, as one asked again waits for the person's answer.
const rolesRequired = (from: number) =>
  fitted((at) => `${ROLES[at % 3] ?? ""} [${at + from}] (required)`, 1000);
// Forms of the sixteenth round, each with a status inside each line's label, before more of it.
export const MID_STATUS_FORMS = [
  {
    question: rolesRequired(0),
    draft: fitted(
      (at) =>
        `Task ${at} (${CITIES[at % 8] ?? ""}) (required) / stage ${at} (optional): done ${at}`,
      4000,
    ),
  },
  {
    question: rolesRequired(2),
    draft: fitted(
      (at) =>
        `Entry ${at} (required) (${CITIES[at % 8] ?? ""}) - ${CITIES[(at + 1) % 8] ?? ""}: yes`,
      4000,
    ),
  },
];
// Forms of the seventeenth round, each with words after a status on each line.
export const WORDED_STATUS_FORMS = [
  {
    question: lines(
      16,
      (at) =>
        `Project ${at + 1} (discovery): outline / team ${at + 1} (optional) - phase ${at + 1}`,
    ).padEnd(1000),
    draft: lines(
      53,
      (at) =>
        `Project ${at + 1} (required) / Task ${at + 1} (optional) - Team ${at + 1} (planning): Complete`,
    ).padEnd(4000),
  },
];
// Forms of those rounds that read past the limit of 80 million units, refused as too long, as the
// owner chose on 2026-12-15 over a higher limit.
export const PAST_LIMIT_FORMS = [
  {
    question: rolesRequired(1),
    draft: fitted(
      (at) =>
        `Task ${at} (${CITIES[at % 8] ?? ""}) (required) / stage ${at} (optional) - phase ${at}: done ${at}`,
      4000,
    ),
  },
  {
    question: fitted((at) => `Role ${at} (${CITIES[at % 8] ?? ""}) [t${at}] (optional)`, 1000),
    draft: fitted((at) => `Job ${at} (optional) role ${at} (${CITIES[at % 8] ?? ""}): ok`, 4000),
  },
  {
    question: fitted((at) => `Role ${at} (${CITIES[at % 8] ?? ""}) (design)`, 1000),
    draft: fitted((at) => `Task ${at} (required) format ${at} (design): yes`, 4000),
  },
  {
    question: fitted((at) => `خبرة ${at} (${CITIES[at % 8] ?? ""}) [فريق ${at}] (مطلوب)`, 1000),
    draft: fitted((at) => `بند ${at} (مطلوب) وصف ${at} (${CITIES[at % 8] ?? ""}): تم`, 4000),
  },
];
