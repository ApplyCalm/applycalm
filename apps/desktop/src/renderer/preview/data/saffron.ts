// Made-up: an application where the agent waits for the person to answer a question.
import type { Application } from "../model.ts";
import { CVS } from "./cvs.ts";
import { at, EMAIL, PHONE } from "./time.ts";

const FORM = "jobs.lever.co/saffronpay/8d1e4b2c/apply";
const FILE = "Maya-Haddad-CV-Saffron.pdf";
const QUESTION = "Describe your experience with PCI DSS or other payment compliance work.";

export const saffron: Application = {
  id: "saffron",
  role: "Product Engineer, Payments",
  company: "Saffron Pay",
  site: "jobs.lever.co",
  siteConfirmed: true,
  route: "site",
  status: "needsYou",
  waiting: "question",
  changed: at(11, 5),
  salary: { low: 85_000, high: 100_000, currency: "GBP" },
  location: "London or remote, UK",
  cv: { from: "payments", version: 1 },
  agentDriving: false,
  tabs: [
    {
      name: "Saffron Pay - Product Engineer, Payments",
      host: "jobs.lever.co",
      path: "/saffronpay/8d1e4b2c/apply",
    },
  ],
  page: {
    language: "en",
    company: "Saffron Pay",
    heading: "Product Engineer, Payments",
    place: "London or remote, UK",
    fields: [
      { name: "Full name", value: "Maya Haddad", kind: "text" },
      { name: "Email", value: EMAIL, kind: "text" },
      { name: "Phone", value: PHONE, kind: "text" },
      { name: "Resume/CV", value: FILE, kind: "file" },
      { name: "Current company", value: "Lumen Atlas", kind: "text" },
      { name: QUESTION, value: "", kind: "long" },
    ],
    submit: "Submit application",
  },
  feed: [
    {
      kind: "person",
      at: at(10, 40),
      text: "Apply to this one. They will care about payments, so lead with the checkout work at Lumen Atlas.",
    },
    {
      kind: "run",
      at: at(10, 41),
      seconds: 52,
      steps: [
        { at: at(10, 41), step: "openedJob", detail: FORM },
        { at: at(10, 42), step: "readJob" },
      ],
    },
    { kind: "site", at: at(10, 42), address: "jobs.lever.co", answer: "yes" },
    {
      kind: "run",
      at: at(10, 43),
      seconds: 41,
      steps: [
        { at: at(10, 43), step: "readProfile" },
        { at: at(10, 44), step: "comparedFit" },
      ],
    },
    {
      kind: "fit",
      at: at(10, 44),
      chosen: true,
      cvs: CVS,
      cv: "payments",
      reasons: [
        {
          en: "It leads with the hosted payment fields, which this role asks about",
          ar: "تبدأ بحقول الدفع المستضافة التي تسأل عنها هذه الوظيفة",
        },
        { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
      ],
      strengths: [
        {
          en: "Moved a checkout to hosted payment fields at Lumen Atlas",
          ar: "نقلت صفحة الدفع في لومن أطلس إلى حقول الدفع المستضافة",
        },
      ],
      gaps: [
        {
          en: "No work with a card issuer or a bank",
          ar: "لا خبرة لها مع جهة تصدر البطاقات أو مع بنك",
        },
      ],
    },
    {
      kind: "run",
      at: at(10, 45),
      seconds: 262,
      steps: [
        { at: at(10, 45), step: "wroteCv" },
        { at: at(10, 49), step: "savedPdf", detail: FILE },
      ],
    },
    {
      kind: "cv",
      language: "en",
      at: at(10, 49),
      approvedAt: at(10, 58),
      name: "Maya Haddad",
      headline: "Product engineer",
      sections: [
        {
          heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
          lines: [
            {
              was: "Moved card entry to the payment provider's hosted fields.",
              text: "Moved card entry to the payment provider's hosted fields, which took checkout out of PCI DSS scope for stored card data.",
              change: { kind: "rewritten", source: "Lumen Atlas · Checkout", kept: true },
            },
            { text: "Built the charting library behind the analytics dashboard." },
          ],
        },
      ],
    },
    {
      kind: "run",
      at: at(10, 59),
      seconds: 200,
      steps: [
        { at: at(10, 59), step: "openedForm", detail: FORM },
        { at: at(11, 0), step: "filledContact" },
        { at: at(11, 1), step: "attachedCv", detail: FILE },
        { at: at(11, 2), step: "filledHistory" },
      ],
    },
    {
      kind: "agent",
      at: at(11, 5),
      text: {
        en: "This question needs your own words. I drafted an answer from your checkout project at Lumen Atlas. Edit it, then send it.",
        ar: "هذا السؤال يحتاج إلى كلماتك. كتبتُ مسودة من مشروع صفحة الدفع في لومن أطلس. عدّليها ثم أرسليها.",
      },
    },
    {
      kind: "question",
      at: at(11, 5),
      question: QUESTION,
      draft:
        "At Lumen Atlas I moved card entry to the payment provider's hosted fields, which took our checkout out of PCI DSS scope for stored card data. I wrote the review checklist the team still uses before each release.",
      saved: false,
    },
  ],
};
