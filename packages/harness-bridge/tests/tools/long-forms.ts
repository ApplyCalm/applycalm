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
