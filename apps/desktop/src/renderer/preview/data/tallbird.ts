// Made-up: an application whose CV changes wait for the person.
import type { Application } from "../model.ts";
import { CVS } from "./cvs.ts";
import { at } from "./time.ts";

export const tallbird: Application = {
  id: "tallbird",
  role: "UI Engineer",
  company: "Tallbird Health",
  site: "careers.tallbirdhealth.com",
  siteConfirmed: true,
  route: "site",
  status: "needsYou",
  waiting: "cvChanges",
  changed: at(10, 31),
  deadline: new Date(2026, 11, 18),
  salary: { low: 70_000, high: 82_000, currency: "EUR" },
  location: "Berlin, hybrid",
  agentDriving: false,
  tabs: [
    {
      name: "UI Engineer · Tallbird Health careers",
      host: "careers.tallbirdhealth.com",
      path: "/jobs/ui-engineer",
    },
  ],
  page: {
    language: "en",
    company: "Tallbird Health",
    heading: "UI Engineer",
    place: "Berlin, hybrid",
    intro: [
      "Tallbird Health builds the records and booking tools that 900 clinics in Germany and Austria use every day.",
      "You will join a team of five engineers and one designer, and own the components that every screen of the clinic app is built from.",
      "We work from our Berlin office on Tuesdays and Thursdays.",
    ],
    fields: [],
  },
  feed: [
    {
      kind: "run",
      at: at(10, 12),
      seconds: 47,
      steps: [
        {
          at: at(10, 12),
          step: "openedJob",
          detail: "careers.tallbirdhealth.com/jobs/ui-engineer",
        },
        { at: at(10, 13), step: "readJob" },
      ],
    },
    { kind: "site", at: at(10, 13), address: "careers.tallbirdhealth.com", answer: "yes" },
    {
      kind: "run",
      at: at(10, 14),
      seconds: 55,
      steps: [
        { at: at(10, 14), step: "readProfile" },
        { at: at(10, 15), step: "comparedFit" },
      ],
    },
    {
      kind: "fit",
      at: at(10, 15),
      chosen: true,
      cvs: CVS,
      cv: "frontend",
      reasons: [
        {
          en: "It shows the booking flow you built for dental clinics",
          ar: "تعرض مسار الحجز الذي بنيتِه لعيادات الأسنان",
        },
        { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
      ],
      strengths: [
        {
          en: "Built the booking flow for a chain of dental clinics",
          ar: "بنت مسار الحجز لسلسلة عيادات أسنان",
        },
        {
          en: "Ran accessibility audits at Lumen Atlas",
          ar: "أجرت تدقيقات لإمكانية الوصول في لومن أطلس",
        },
      ],
      gaps: [
        {
          en: "The role is in Berlin two days a week. Your profile says you prefer remote work.",
          ar: "الوظيفة في برلين يومين في الأسبوع، وملفك يقول إنك تفضّلين العمل عن بُعد.",
        },
      ],
    },
    {
      kind: "run",
      at: at(10, 22),
      seconds: 518,
      steps: [{ at: at(10, 22), step: "wroteCv" }],
    },
    {
      kind: "agent",
      at: at(10, 31),
      text: {
        en: "I made four changes to your CV for this role, each from your profile. Keep the ones you want, then approve the CV.",
        ar: "أجريتُ أربعة تغييرات على سيرتك الذاتية لهذه الوظيفة، وكلها من ملفك. أبقي ما تريدينه منها، ثم وافقي على السيرة.",
      },
    },
    {
      kind: "cv",
      language: "en",
      at: at(10, 31),
      name: "Maya Haddad",
      headline: "Frontend engineer",
      sections: [
        {
          heading: "Summary",
          lines: [
            {
              was: "Frontend engineer with seven years of experience building web apps.",
              text: "Frontend engineer with seven years of experience, including booking and records tools for clinics.",
              change: { kind: "rewritten", source: "Corvid Studio · Clinic booking", kept: true },
            },
          ],
        },
        {
          heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
          lines: [
            { text: "Built React components for the analytics dashboard." },
            {
              text: "Ran accessibility audits of the dashboard against WCAG 2.2 AA.",
              change: { kind: "added", source: "Lumen Atlas · Accessibility audits", kept: true },
            },
          ],
        },
        {
          heading: "Corvid Studio · Frontend engineer · 2019 to 2022",
          lines: [
            {
              was: "Built the booking flow for a chain of dental clinics.",
              text: "Built the booking flow for 30 dental clinics, used by 12,000 patients a month.",
              change: { kind: "rewritten", source: "Corvid Studio · Clinic booking", kept: true },
            },
            {
              text: "Maintained the jQuery storefront for a furniture retailer.",
              change: { kind: "removed", source: "Corvid Studio · Storefront", kept: true },
            },
          ],
        },
      ],
    },
  ],
};
