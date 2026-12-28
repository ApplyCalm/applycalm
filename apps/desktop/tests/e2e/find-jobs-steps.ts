// What the end-to-end tests of Find jobs share: a made-up person, the jobs of each made-up site as
// the scripted stand-in for the AI hands them back, and the way to a list (AGENTS.md, rule 8).
import { writeFileSync } from "node:fs";
import type { Page } from "playwright-core";
import { fakeHarnessFile, shown, STEP_MS } from "./app.ts";
import { firstTurnCalls, JOB } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { opens } from "./profile-steps.ts";

export type Language = "en" | "ar";
/** The site of the lists, which the browser finds on this computer. */
export const SITE = "jobs.example";

/** Work the person did, and what they look for. */
const PERSON = {
  en: {
    name: "Rana Example",
    company: "Lumen Atlas",
    role: "Frontend engineer",
    did: "Built the design system of a map editor in React and TypeScript.",
    roles: ["Frontend engineer"],
    places: ["Berlin"],
    currency: "EUR",
  },
  ar: {
    name: "رنا مثال",
    company: "أطلس لومن",
    role: "مهندسة واجهات",
    did: "بنيت نظام التصميم لمحرر خرائط باستخدام React وTypeScript.",
    roles: ["مهندسة واجهات"],
    places: ["القاهرة"],
    currency: "EGP",
  },
};
export const personOf = (language: Language) => PERSON[language];

/** Saves the person's profile through the page's own bridge. */
export const savePerson = (page: Page, language: Language) =>
  page.evaluate(async ({ name, company, role, did, roles, places, currency }) => {
    const nothing = { headline: "", email: "", phone: "", place: "", notice: "" };
    const none = { links: [], rightToWork: [], languages: [] };
    const { marks } = await window.applycalm.getProfile();
    const mark = marks.contact;
    await window.applycalm.saveContact({
      name,
      ...nothing,
      email: "rana@example.com",
      ...none,
      mark,
    });
    const job = { company, role, from: "2019", to: null };
    await window.applycalm.saveJob({ jobId: null, ...job });
    const [added] = (await window.applycalm.getProfile()).jobs;
    if (added === undefined) throw new Error("The job was not saved.");
    const jobId = added.id;
    const entry = { name: "Design system", text: did, skills: ["React"], useInCvs: true };
    await window.applycalm.saveEntry({ jobId, entryId: null, ...entry });
    const salary = { low: 70_000, currency, per: "year" as const };
    await window.applycalm.savePreferences({
      roles,
      places,
      remote: true,
      salary,
      mark: marks.preferences,
    });
  }, PERSON[language]);

type Holds = "yes" | "no" | "unknown";
interface Listed {
  readonly title: string;
  readonly company: string;
  readonly place: string;
  readonly pay?: string;
  /** What it says of each wish, where the jobs of the page differ in it. */
  readonly holds?: readonly Holds[];
  readonly facts?: readonly { label: string; kind: "must" | "plus" | "is"; quote: string }[];
  readonly verdict: "good" | "look" | "out";
  readonly fits: { readonly text: string; readonly quote: string } | null;
  readonly gap: { readonly text: string; readonly quote: string } | null;
}

const german = (kind: "must" | "plus", quote: string) => [{ label: "German", kind, quote }];
const LISTS: Record<Language, readonly Listed[]> = {
  en: [
    {
      title: "Frontend Engineer, Maps",
      company: "Kestrel Maps",
      place: "Berlin",
      pay: "€75,000 to €90,000",
      verdict: "good",
      fits: { text: "React and TypeScript, 5 years", quote: "React and TypeScript, 5 years." },
      gap: { text: "Asks for experience with maps", quote: "Experience with maps." },
    },
    {
      title: "UI Engineer",
      company: "Tallbird Health",
      place: "Remote, Germany",
      verdict: "good",
      fits: { text: "Design systems, as at your last job", quote: "You build our design system." },
      gap: null,
    },
    {
      title: "React Developer",
      company: "Saffron Pay",
      place: "Hybrid, Berlin",
      pay: "€72,000",
      facts: german("must", "German at C1 is required."),
      verdict: "look",
      fits: { text: "React", quote: "React, and payments." },
      gap: { text: "Asks for German at C1", quote: "German at C1 is required." },
    },
    {
      title: "Senior Web Developer",
      company: "Orchard Lane",
      place: "Berlin",
      facts: german("plus", "German is a plus."),
      verdict: "look",
      fits: { text: "JavaScript", quote: "JavaScript, 8 years." },
      gap: { text: "Asks for 8 years", quote: "JavaScript, 8 years." },
    },
    {
      title: "Shop Frontend Developer",
      company: "Harbor Books",
      place: "Leipzig, or remote",
      pay: "€70,000",
      facts: german("must", "Fluent German is required."),
      verdict: "look",
      fits: { text: "React", quote: "Vue or React." },
      gap: null,
    },
    {
      title: "Frontend Consultant",
      company: "Many Hands Staffing",
      place: "Berlin",
      facts: [{ label: "Agency", kind: "is", quote: "We are a recruitment agency" }],
      verdict: "out",
      fits: null,
      gap: { text: "An agency fills it for a client", quote: "We are a recruitment agency" },
    },
  ],
  ar: [
    {
      title: "مهندسة واجهات للخرائط",
      company: "خرائط العاصفة",
      place: "القاهرة",
      pay: "٤٠٬٠٠٠ جنيه",
      verdict: "good",
      fits: { text: "React وTypeScript", quote: "خبرة خمس سنوات في React وTypeScript" },
      gap: { text: "تطلب خبرة في الخرائط", quote: "وخبرة في الخرائط." },
    },
    {
      title: "مهندسة تصميم واجهات",
      company: "عيادات النخيل",
      place: "عن بُعد",
      verdict: "good",
      fits: { text: "نظام تصميم، كما في عملك الأخير", quote: "تبنين نظام التصميم لدينا." },
      gap: null,
    },
    {
      title: "مطوّرة React",
      company: "دفعات الزعفران",
      place: "القاهرة",
      pay: "٣٨٬٠٠٠ جنيه",
      facts: [{ label: "الألمانية", kind: "must", quote: "الألمانية شرط." }],
      verdict: "look",
      fits: { text: "React", quote: "React والمدفوعات." },
      gap: { text: "تشترط الألمانية", quote: "الألمانية شرط." },
    },
    {
      title: "مطوّرة ويب أولى",
      company: "بستان الحي",
      place: "القاهرة",
      facts: [{ label: "الألمانية", kind: "plus", quote: "الألمانية ميزة إضافية." }],
      verdict: "look",
      fits: { text: "JavaScript", quote: "خبرة ثماني سنوات في JavaScript." },
      gap: { text: "تطلب ثماني سنوات", quote: "خبرة ثماني سنوات في JavaScript." },
    },
  ],
};
export const jobsOf = (language: Language) => LISTS[language];

/** The jobs of the page a script draws, as the stand-in hands them back. */
export const drawnFor = (language: Language): readonly Listed[] => [
  {
    title: "Frontend Engineer, Maps",
    company: "Kestrel Maps",
    place: "Berlin",
    holds: ["yes", language === "en" ? "yes" : "no", "unknown"],
    verdict: "good",
    fits: { text: "React and TypeScript, 5 years", quote: "React and TypeScript, 5 years." },
    gap: null,
  },
  {
    title: "Map Tiles Engineer",
    company: "Kestrel Maps",
    place: "Remote",
    holds: ["unknown", "yes", "unknown"],
    verdict: "look",
    fits: null,
    gap: { text: "Asks for Rust", quote: "Rust, and map tiles." },
  },
  {
    title: "Office Manager",
    company: "Kestrel Maps",
    place: "Vienna",
    holds: ["unknown", "no", "unknown"],
    verdict: "out",
    fits: null,
    gap: { text: "An office job, with no code", quote: "You run our office in Vienna." },
  },
];
export const DRAWN = drawnFor("en");

/** The twelve jobs of a longer list. */
export const MANY = Array.from({ length: 12 }, (_, at) => ({
  title: `Map Editor ${String(at + 1)}`,
  place: "Vienna",
  company: "Kestrel Maps",
  verdict: "look" as const,
  fits: { text: "Edits maps", quote: "You edit our maps." },
  gap: null,
}));

/** The turn that reads the list, with the `wishes` for each job without its own, a no by its place. */
export const listedTurn = (
  jobs: readonly Pick<Listed, "title" | "company" | "place" | "pay" | "facts" | "holds">[],
  wishes: readonly Holds[],
  questions: readonly string[] = [],
  total: number | null = null,
) => ({
  calls: [
    {
      name: "ac_jobs_listed",
      arguments: {
        jobs: jobs.map(({ title, company, place, pay = "", facts = [], holds }, at) => {
          const answers = wishes.map((every, wish) => {
            const says = holds?.[wish] ?? every;
            return { holds: says, quote: says === "no" ? place : "" };
          });
          const row = { link: at + 1, title, company, place, pay, wishes: answers, facts };
          return row;
        }),
        questions,
        total,
        unlinked: 0,
      },
    },
  ],
});

/** The turn that compares the jobs with the profile, with the CV of `cvs` that fits each best. */
export const judgedTurn = (
  jobs: readonly Pick<Listed, "verdict" | "fits" | "gap">[],
  cvs: readonly number[] = [],
) => ({
  calls: [
    {
      name: "ac_jobs_judged",
      arguments: {
        jobs: jobs.map(({ verdict, fits, gap }, at) => {
          const row = { job: at + 1, verdict, fits, gap, cv: cvs[at] ?? null };
          return row;
        }),
      },
    },
  ],
});

/** The first turn of an application, which ends as it asks about the site of `form`. */
export const applicationTurn = (
  form: string,
  { title, company }: Pick<Listed, "title" | "company">,
) => ({
  calls: firstTurnCalls(form).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, company, role: title } } : call,
  ),
});

export const scriptTurns = (userData: string, turns: readonly object[]) =>
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);

export const findHere = (page: Page, say: Say) =>
  page
    .locator("[data-part=browser]")
    .getByRole("button", { name: say("findJobs.here.press"), exact: true });

/** Opens `address` in the browser beside the list and waits until its jobs can be read. */
export async function openList(page: Page, say: Say, address: string): Promise<void> {
  await opens(page, say, address);
  await shown(page.locator("[data-part=find-here]:not(:disabled)"), { timeout: STEP_MS });
}

/** The card a site gets before its first list is read, in the pane beside the page. */
export const listCard = (page: Page) => page.locator("[data-part=site-card]");

/** Presses Find jobs here for the first time on the site, and says yes to its card. */
export async function pressAndAgree(page: Page, say: Say): Promise<void> {
  await findHere(page, say).click();
  const yes = listCard(page).getByRole("button", { name: say("findJobs.site.yes") });
  await shown(yes, { timeout: STEP_MS });
  await yes.click();
}

export const jobRow = (page: Page, title: string) =>
  page.locator("[data-part=found-job]").filter({ hasText: title });
