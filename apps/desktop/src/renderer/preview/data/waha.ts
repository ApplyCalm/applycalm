// Made-up: an application to an Arabic posting, which the agent is filling now.
import type { Application } from "../model.ts";
import { CVS } from "./cvs.ts";
import { at, EMAIL, PHONE } from "./time.ts";

const FORM = "jobs.wahatech.jo/ar/apply/frontend-118";
const FILE = "Maya-Haddad-CV-Waha.pdf";

export const waha: Application = {
  id: "waha",
  role: "مطوّر واجهات أمامية",
  company: "واحة للتقنية",
  site: "jobs.wahatech.jo",
  siteConfirmed: true,
  route: "site",
  status: "inProgress",
  changed: at(11, 18),
  deadline: new Date(2026, 11, 20),
  location: "عمّان، الأردن",
  cv: { from: "frontend-ar", version: 1 },
  agentDriving: true,
  tabs: [
    {
      name: "مطوّر واجهات أمامية - واحة للتقنية",
      host: "jobs.wahatech.jo",
      path: "/ar/apply/frontend-118",
    },
  ],
  page: {
    language: "ar",
    company: "واحة للتقنية",
    heading: "مطوّر واجهات أمامية",
    place: "عمّان، الأردن",
    fields: [
      { name: "الاسم الكامل", value: "مايا حداد", kind: "text" },
      { name: "البريد الإلكتروني", value: EMAIL, kind: "text" },
      { name: "رقم الهاتف", value: PHONE, kind: "text" },
      { name: "السيرة الذاتية", value: FILE, kind: "file" },
      { name: "سنوات الخبرة", value: "", kind: "text" },
      { name: "لماذا تريد الانضمام إلى واحة للتقنية؟", value: "", kind: "long" },
    ],
    submit: "إرسال الطلب",
  },
  feed: [
    {
      kind: "run",
      at: at(11, 2),
      seconds: 63,
      steps: [
        { at: at(11, 2), step: "openedJob", detail: FORM },
        { at: at(11, 3), step: "readJob" },
      ],
    },
    { kind: "site", at: at(11, 3), address: "jobs.wahatech.jo", answer: "yes" },
    {
      kind: "run",
      at: at(11, 4),
      seconds: 70,
      steps: [
        { at: at(11, 4), step: "readProfile" },
        { at: at(11, 5), step: "comparedFit" },
      ],
    },
    {
      kind: "fit",
      at: at(11, 6),
      chosen: true,
      cvs: CVS,
      cv: "frontend-ar",
      reasons: [{ en: "It is in Arabic, like the posting", ar: "مكتوبة بالعربية، مثل الإعلان" }],
      strengths: [
        {
          en: "Seven years of front-end work, and Arabic as a first language",
          ar: "سبع سنوات في الواجهات الأمامية، والعربية لغتها الأم",
        },
      ],
      gaps: [
        {
          en: "The posting asks for Angular. Your profile lists React only.",
          ar: "الإعلان يطلب Angular، وملفك يذكر React فقط.",
        },
      ],
    },
    {
      kind: "run",
      at: at(11, 7),
      seconds: 301,
      steps: [
        { at: at(11, 7), step: "wroteCv" },
        { at: at(11, 12), step: "savedPdf", detail: FILE },
      ],
    },
    {
      kind: "cv",
      language: "ar",
      at: at(11, 12),
      approvedAt: at(11, 14),
      name: "مايا حداد",
      headline: "مطوّرة واجهات أمامية أولى",
      sections: [
        {
          heading: "لومن أطلس · مطوّرة واجهات أمامية أولى · 2022 حتى الآن",
          lines: [
            {
              was: "بنيت مكوّنات React للوحة التحليلات.",
              text: "بنيت مكتبة الرسوم البيانية التي تقوم عليها لوحة التحليلات، ويستخدمها 40,000 حساب.",
              change: {
                kind: "rewritten",
                source: "لومن أطلس · مكتبة الرسوم البيانية",
                kept: true,
              },
            },
            {
              text: "قدت نظام التصميم الذي تستخدمه أربعة فرق منتجات.",
              change: { kind: "added", source: "لومن أطلس · نظام التصميم", kept: true },
            },
          ],
        },
      ],
    },
    {
      kind: "run",
      at: at(11, 15),
      seconds: 290,
      live: true,
      steps: [
        { at: at(11, 15), step: "openedForm", detail: FORM },
        { at: at(11, 16), step: "filledContact" },
        { at: at(11, 18), step: "attachedCv", detail: FILE },
        { at: at(11, 18), step: "filling" },
      ],
    },
  ],
};
