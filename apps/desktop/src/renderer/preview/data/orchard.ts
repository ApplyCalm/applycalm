// Made-up: an application where the person chooses Tailor and fill or Skip after the fit card.
import type { Application } from "../model.ts";
import { CVS } from "./cvs.ts";
import { at } from "./time.ts";

export const orchard: Application = {
  id: "orchard",
  role: "Frontend Developer",
  company: "Orchard Lane",
  site: "orchardlane.io",
  siteConfirmed: true,
  route: "site",
  status: "needsYou",
  waiting: "fit",
  changed: at(9, 47),
  salary: { low: 55_000, high: 65_000, currency: "GBP" },
  location: "Manchester, UK",
  agentDriving: false,
  tabs: [
    {
      name: "Frontend Developer | Orchard Lane",
      host: "orchardlane.io",
      path: "/careers/frontend-developer",
    },
  ],
  page: {
    language: "en",
    company: "Orchard Lane",
    heading: "Frontend Developer",
    place: "Manchester, UK",
    intro: [
      "Orchard Lane makes the ordering app that 300 farm shops use to take orders for collection.",
      "Our front end is written in Vue 3. You will own its checkout and its order history.",
    ],
    fields: [],
  },
  feed: [
    {
      kind: "run",
      at: at(9, 41),
      seconds: 58,
      steps: [
        { at: at(9, 41), step: "openedJob", detail: "orchardlane.io/careers/frontend-developer" },
        { at: at(9, 42), step: "readJob" },
      ],
    },
    { kind: "site", at: at(9, 42), address: "orchardlane.io", answer: "yes" },
    {
      kind: "run",
      at: at(9, 45),
      seconds: 97,
      steps: [
        { at: at(9, 45), step: "readProfile" },
        { at: at(9, 46), step: "comparedFit" },
      ],
    },
    {
      kind: "agent",
      at: at(9, 47),
      text: {
        en: "This role fits part of your experience. Read the gaps before you choose.",
        ar: "هذه الوظيفة تناسب جزءًا من خبرتك. اقرئي ما ينقص قبل أن تختاري.",
      },
    },
    {
      kind: "fit",
      at: at(9, 47),
      chosen: false,
      cvs: CVS,
      cv: "payments",
      reasons: [
        {
          en: "It leads with the checkout and the order history you built, which this job owns",
          ar: "تبدأ بصفحة الدفع وسجل الطلبات اللذين بنيتِهما، وهما من عمل هذه الوظيفة",
        },
        { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
      ],
      strengths: [
        {
          en: "Built a checkout and an order history at Lumen Atlas",
          ar: "بنت صفحة دفع وسجل طلبات في لومن أطلس",
        },
        { en: "Seven years of front-end work", ar: "سبع سنوات في الواجهات الأمامية" },
      ],
      gaps: [
        {
          en: "The front end is Vue 3. Your profile lists React only.",
          ar: "الواجهة مكتوبة بـ Vue 3، وملفك يذكر React فقط.",
        },
        {
          en: "The salary is under the range in your saved answer.",
          ar: "الراتب أقل من النطاق المذكور في إجابتك المحفوظة.",
        },
      ],
    },
  ],
};
