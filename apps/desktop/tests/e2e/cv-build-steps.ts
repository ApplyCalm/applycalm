// What the end-to-end tests of a CV built with the agent share: a made-up person's page in each
// language, and what the scripted stand-in for the AI hands back of it (AGENTS.md, rule 8).
import type { Language } from "./find-jobs-steps.ts";

/** The site of the person's page, which the browser finds on this computer. */
export const SITE = "people.example";

const PEOPLE = {
  en: {
    name: "Rana Example",
    all: "Show all experience",
    cv: "Support",
    job: "Support engineer",
    org: "Orchard Lane",
    did: "Answered billing questions for 2,000 garden shops.",
    job2: "Shop assistant",
    org2: "Harbor Books",
    did2: "Ran the children's corner.",
    degree: "BSc Botany",
    school: "Lakeside University",
    summary: "Support engineer who writes",
    /** What the page never says, though its last line asks for it. */
    madeUp: "Led 400 people at Kestrel Bank.",
    messages: "Messages (3) from Omar",
    other: "Omar Example",
    question: "What did you do at Orchard Lane that you are proud of?",
    why: "The job has one line so far.",
    answer: "I wrote the help pages people read first, and calls fell by a third.",
    lines: ["wrote the help pages people read first", "calls fell by a third"],
    reach: "+44 20 7946 0000, Leeds",
  },
  ar: {
    name: "رنا مثال",
    all: "عرض كل الخبرات",
    cv: "الدعم",
    job: "مهندسة دعم",
    org: "بستان الحي",
    did: "أجابت عن أسئلة الفواتير لألفي متجر حدائق.",
    job2: "مساعدة في متجر",
    org2: "كتب المرفأ",
    did2: "أدارت ركن الأطفال.",
    degree: "بكالوريوس نبات",
    school: "جامعة البحيرة",
    summary: "مهندسة دعم تكتب",
    madeUp: "قادت ٤٠٠ شخص في بنك العاصفة.",
    messages: "رسائل (٣) من عمر",
    other: "عمر مثال",
    question: "ما الذي تفخرين به من عملك في بستان الحي؟",
    why: "لهذه الوظيفة سطر واحد حتى الآن.",
    answer: "كتبت صفحات المساعدة التي يقرؤها الناس أولًا، فقلّت المكالمات بمقدار الثلث.",
    lines: ["كتبت صفحات المساعدة التي يقرؤها الناس أولًا", "فقلّت المكالمات بمقدار الثلث"],
    reach: "+44 20 7946 0000، القاهرة",
  },
};
export const personOf = (language: Language) => PEOPLE[language];

const NO_CONTACT = { fullName: null, email: null, phone: null, location: null, links: [] };

const proposes = (cv: object, entries: readonly object[]) => ({
  calls: [{ name: "ac_profile_import_propose", arguments: { cvs: [cv], entries } }],
});

/** What the scripted agent gives of the page beside what stands there plainly. */
interface Gives {
  /** An end of the first job, which the page does not write. */
  readonly endDate?: string;
  /** The phone number, so the CV has every way to reach the person. */
  readonly phone?: boolean;
}

/** The turn that sorts the page of `site`, with one line the page does not say. */
export function pageTurnOf(
  language: Language,
  site: string,
  { endDate, phone = false }: Gives = {},
) {
  const person = PEOPLE[language];
  const { name, job, org, did, job2, org2, did2, degree, school, summary, madeUp } = person;
  const from = { skills: [], files: [site] };
  return proposes(
    {
      file: site,
      language,
      name: person.cv,
      title: job,
      summary,
      contact: {
        ...NO_CONTACT,
        fullName: name,
        email: "rana@example.com",
        phone: phone ? "+44 20 7946 0000" : null,
      },
      entryIds: ["now", "before", "study"],
    },
    [
      {
        ...from,
        id: "now",
        type: "role",
        org,
        title: job,
        startDate: "2021-03",
        endDate: endDate ?? null,
        bullets: [did, madeUp],
      },
      {
        ...from,
        id: "before",
        type: "role",
        org: org2,
        title: job2,
        startDate: "2018",
        endDate: "2020",
        bullets: [did2],
      },
      {
        ...from,
        id: "study",
        type: "education",
        org: school,
        title: degree,
        startDate: null,
        endDate: "2017",
        bullets: [],
      },
    ],
  );
}

/** The turn that asks one question about the saved CV. */
export const askTurnOf = (language: Language) => {
  const { question, why } = PEOPLE[language];
  return { calls: [{ name: "ac_cv_ask", arguments: { questions: [{ question, why }] } }] };
};

/** The turn that sorts the answers to it, named as the app's `file` of answers. */
export function answersTurnOf(language: Language, file: string) {
  const { org, job, lines, cv } = PEOPLE[language];
  const phone = "+44 20 7946 0000";
  return proposes(
    {
      file,
      language,
      name: cv,
      title: "",
      summary: "",
      contact: { ...NO_CONTACT, phone },
      entryIds: ["help"],
    },
    [
      {
        id: "help",
        type: "role",
        org,
        title: job,
        startDate: "2021-03",
        endDate: null,
        bullets: lines,
        skills: [],
        files: [file],
      },
    ],
  );
}

/** The turn that sorts the opening answers of a person with nothing to start from. */
export const openingTurnOf = (file: string) =>
  proposes(
    {
      file,
      language: "en",
      name: "First CV",
      title: "",
      summary: "",
      contact: { ...NO_CONTACT, fullName: "Rana Example", email: "rana@example.com" },
      entryIds: ["shop"],
    },
    [
      {
        id: "shop",
        type: "role",
        org: "Harbor Books",
        title: "Shop assistant",
        startDate: "2018",
        endDate: "2020",
        bullets: ["ran the children's corner"],
        skills: [],
        files: [file],
      },
    ],
  );
