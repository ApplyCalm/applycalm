// Made-up: an application that is filled and waits for the person to press Submit.
import type { Application } from "../model.ts";
import { CVS, usedCv } from "./cvs.ts";
import { at, EMAIL, PHONE } from "./time.ts";

const FORM = "job-boards.greenhouse.io/fernbrookanalytics/jobs/7204415";
const FILE = "Maya-Haddad-CV-Fernbrook.pdf";
const WHY = "Why do you want to work at Fernbrook Analytics?";

export const fernbrook: Application = {
  id: "fernbrook",
  role: "Senior Frontend Engineer",
  company: "Fernbrook Analytics",
  site: "job-boards.greenhouse.io",
  siteConfirmed: true,
  route: "site",
  status: "ready",
  waiting: "ready",
  changed: at(10, 52),
  deadline: new Date(2026, 11, 12),
  salary: { low: 78_000, high: 92_000, currency: "EUR" },
  location: "Remote, Europe",
  cv: usedCv("frontend"),
  agentDriving: false,
  tabs: [
    {
      name: "Job Application for Senior Frontend Engineer at Fernbrook Analytics",
      host: "job-boards.greenhouse.io",
      path: "/fernbrookanalytics/jobs/7204415",
    },
    { name: "About us · Fernbrook Analytics", host: "fernbrookanalytics.com", path: "/about" },
  ],
  page: {
    language: "en",
    company: "Fernbrook Analytics",
    heading: "Senior Frontend Engineer",
    place: "Remote, Europe",
    fields: [
      { name: "First name", value: "Maya", kind: "text" },
      { name: "Last name", value: "Haddad", kind: "text" },
      { name: "Email", value: EMAIL, kind: "text" },
      { name: "Phone", value: PHONE, kind: "text" },
      { name: "Resume/CV", value: FILE, kind: "file" },
      { name: "Current company", value: "Lumen Atlas", kind: "text" },
      { name: "Are you legally authorised to work in the EU?", value: "Yes", kind: "text" },
      { name: "Notice period", value: "One month", kind: "text" },
      {
        name: WHY,
        value:
          "Your dashboards are read by people who are not analysts, and I have spent three years making charts that such people can read. I would like to do that work for a product built around data.",
        kind: "long",
      },
    ],
    submit: "Submit application",
  },
  feed: [
    {
      kind: "run",
      at: at(9, 12),
      seconds: 74,
      steps: [
        { at: at(9, 12), step: "openedJob", detail: FORM },
        { at: at(9, 13), step: "readJob" },
      ],
    },
    { kind: "site", at: at(9, 13), address: "job-boards.greenhouse.io", answer: "yes" },
    {
      kind: "run",
      at: at(9, 14),
      seconds: 48,
      steps: [
        { at: at(9, 14), step: "readProfile" },
        { at: at(9, 15), step: "comparedFit" },
      ],
    },
    {
      kind: "fit",
      at: at(9, 15),
      chosen: true,
      cvs: CVS,
      cv: "frontend",
      reasons: [
        {
          en: "It shows the charting work this team does",
          ar: "تعرض عملك في الرسوم البيانية، وهو عمل هذا الفريق",
        },
        { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
      ],
      strengths: [
        {
          en: "Six years of React and TypeScript, three of them leading a front end",
          ar: "ست سنوات من React وTypeScript، منها ثلاث في قيادة واجهة أمامية",
        },
        {
          en: "Built a charting library like the one this team maintains",
          ar: "بنت مكتبة رسوم بيانية تشبه المكتبة التي يعمل عليها هذا الفريق",
        },
      ],
      gaps: [
        {
          en: "The role asks for WebGL. Your profile has none, so the CV will not claim it.",
          ar: "تطلب الوظيفة خبرة في WebGL، وملفك لا يذكرها، لذلك لن تدّعيها السيرة الذاتية.",
        },
      ],
    },
    {
      kind: "run",
      at: at(9, 17),
      seconds: 365,
      steps: [
        { at: at(9, 17), step: "wroteCv" },
        { at: at(9, 23), step: "savedPdf", detail: FILE },
      ],
    },
    {
      kind: "cv",
      language: "en",
      at: at(9, 24),
      approvedAt: at(9, 31),
      name: "Maya Haddad",
      headline: "Senior frontend engineer",
      sections: [
        {
          heading: "Summary",
          lines: [
            {
              was: "Frontend engineer with seven years of experience building web apps.",
              text: "Frontend engineer with seven years of React and TypeScript, three of them leading the front end of a data product.",
              change: {
                kind: "rewritten",
                source: "Lumen Atlas · Senior frontend engineer",
                kept: true,
              },
            },
          ],
        },
        {
          heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
          lines: [
            {
              was: "Built React components for the analytics dashboard.",
              text: "Built the charting library behind the analytics dashboard, used by 40,000 accounts.",
              change: { kind: "rewritten", source: "Lumen Atlas · Charting library", kept: true },
            },
            {
              text: "Led the design system used by four product teams.",
              change: { kind: "added", source: "Lumen Atlas · Design system", kept: true },
            },
            { text: "Moved card entry to the payment provider's hosted fields." },
          ],
        },
        {
          heading: "Corvid Studio · Frontend engineer · 2019 to 2022",
          lines: [
            { text: "Built the booking flow for a chain of dental clinics." },
            {
              text: "Maintained the jQuery storefront for a furniture retailer.",
              change: { kind: "removed", source: "Corvid Studio · Storefront", kept: false },
            },
          ],
        },
      ],
    },
    {
      kind: "run",
      at: at(9, 32),
      seconds: 134,
      steps: [
        { at: at(9, 32), step: "openedForm", detail: FORM },
        { at: at(9, 32), step: "filledContact" },
        { at: at(9, 33), step: "attachedCv", detail: FILE },
        { at: at(9, 33), step: "filledHistory" },
        {
          at: at(9, 34),
          step: "usedSaved",
          detail: "Are you legally authorised to work in the EU?",
        },
      ],
    },
    {
      kind: "question",
      at: at(9, 35),
      question: WHY,
      draft:
        "Your dashboards are read by people who are not analysts, and I have spent three years making charts that such people can read. I would like to do that work for a product built around data.",
      sentAt: at(10, 48),
      saved: false,
    },
    {
      kind: "run",
      at: at(10, 49),
      seconds: 171,
      steps: [
        { at: at(10, 49), step: "checkedForm" },
        { at: at(10, 52), step: "stoppedBeforeSubmit" },
      ],
    },
    {
      kind: "agent",
      at: at(10, 52),
      text: {
        en: "Every field is filled, and I stopped before Submit. Read the form on the page, then press Submit there.",
        ar: "ملأتُ كل الحقول وتوقفت قبل زر الإرسال. راجعي النموذج في الصفحة، ثم اضغطي زر الإرسال فيها.",
      },
    },
    {
      kind: "ready",
      at: at(10, 52),
      filled: 14,
      fromProfile: 11,
      fromSaved: 2,
      answered: 1,
      file: { name: FILE, whose: "madePdf" },
      waits: true,
    },
  ],
};
