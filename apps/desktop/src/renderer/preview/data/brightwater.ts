// Made-up: an application whose posting closed while the agent wrote its CV, so it settled and
// left Working on (ARCHITECTURE §6.3).
import type { Application } from "../model.ts";
import { CVS } from "./cvs.ts";
import { at } from "./time.ts";

const POSTING = "jobs.lever.co/brightwater/5c1e9a7d";

export const brightwater: Application = {
  id: "brightwater",
  role: "Frontend Engineer, Customer Portal",
  company: "Brightwater Energy",
  site: "jobs.lever.co",
  siteConfirmed: true,
  route: "site",
  status: "inProgress",
  changed: at(10, 31),
  postingClosed: at(10, 31),
  salary: { low: 60_000, high: 70_000, currency: "GBP" },
  location: "Bristol, UK",
  agentDriving: false,
  tabs: [
    {
      name: "Brightwater Energy - Frontend Engineer, Customer Portal",
      host: "jobs.lever.co",
      path: "/brightwater/5c1e9a7d",
    },
  ],
  page: {
    language: "en",
    company: "Brightwater Energy",
    heading: "Frontend Engineer, Customer Portal",
    place: "Bristol, UK",
    intro: ["This job is no longer open."],
    fields: [],
  },
  feed: [
    {
      kind: "run",
      at: at(10, 2),
      seconds: 41,
      steps: [
        { at: at(10, 2), step: "openedJob", detail: POSTING },
        { at: at(10, 3), step: "readJob" },
      ],
    },
    { kind: "site", at: at(10, 3), address: "jobs.lever.co", answer: "yes" },
    {
      kind: "run",
      at: at(10, 4),
      seconds: 66,
      steps: [
        { at: at(10, 4), step: "readProfile" },
        { at: at(10, 5), step: "comparedFit" },
      ],
    },
    {
      kind: "fit",
      at: at(10, 6),
      chosen: true,
      cvs: CVS,
      cv: "frontend",
      reasons: [
        {
          en: "It shows the booking flow and the checkout, as the portal needs",
          ar: "تعرض مسار الحجز وصفحة الدفع، وهما ما تحتاجه البوابة",
        },
        { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
      ],
      strengths: [
        {
          en: "Built a checkout and an order history at Lumen Atlas",
          ar: "بنت صفحة دفع وسجل طلبات في لومن أطلس",
        },
      ],
      gaps: [
        {
          en: "The portal shows energy use as charts on a map. Your profile has no maps.",
          ar: "تعرض البوابة استهلاك الطاقة رسومًا على خريطة، وملفك لا يذكر الخرائط.",
        },
      ],
    },
    {
      kind: "run",
      at: at(10, 8),
      seconds: 1380,
      steps: [{ at: at(10, 8), step: "wroteCv" }],
    },
    { kind: "closed", at: at(10, 31) },
  ],
};
