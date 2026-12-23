// Made-up: the applications that are not in progress, saved for later, sent, or set aside.
import type { Kept } from "../model.ts";
import { usedCv } from "./cvs.ts";
import { at } from "./time.ts";

// Months count from 0, so 10 is November.
const november = (day: number, hours: number, minutes: number) =>
  new Date(2026, 10, day, hours, minutes);

const tidewell: Kept = {
  id: "tidewell",
  role: "Design Systems Engineer",
  company: "Tidewell Labs",
  location: "Remote, Europe",
  route: "site",
  status: "inbox",
  changed: at(8, 55),
  siteConfirmed: false,
  salary: { low: 72_000, high: 86_000, currency: "EUR" },
  answers: [],
  job: {
    language: "en",
    text: [
      "Tidewell Labs makes the tide and weather forecasts that harbour masters and ferry crews check before they sail.",
      "You will own the component library that four product teams build on, and its documentation. We look for someone who has run a design system across teams and cares about accessibility.",
    ],
  },
  events: [{ kind: "saved", at: at(8, 55) }],
};

const quillmark: Kept = {
  id: "quillmark",
  role: "Frontend Engineer, Editor",
  company: "Quillmark",
  location: "Amsterdam, hybrid",
  route: "email",
  status: "inbox",
  changed: november(30, 18, 4),
  // The daily check found it closed when the app opened this morning.
  postingClosed: at(8, 2),
  siteConfirmed: false,
  answers: [],
  job: {
    language: "en",
    text: [
      "Quillmark makes the writing tool that three newsrooms use to draft, edit and publish.",
      "You will work on the editor itself: selection, comments and the cursors of other writers. Send a CV and a short note to jobs@quillmark.example.",
    ],
  },
  events: [{ kind: "saved", at: november(30, 18, 4) }],
};

const saltmarsh: Kept = {
  id: "saltmarsh",
  role: "Senior Frontend Engineer",
  company: "Saltmarsh Freight",
  location: "Manchester, hybrid",
  route: "site",
  status: "applied",
  changed: november(27, 16, 30),
  site: "jobs.ashbyhq.com",
  siteConfirmed: true,
  salary: { low: 75_000, high: 90_000, currency: "GBP" },
  cv: { file: "Maya-Haddad-CV-Saltmarsh.pdf", whose: "madePdf", ...usedCv("frontend") },
  answers: [
    {
      question: "Why do you want to work at Saltmarsh Freight?",
      answer:
        "Your dispatchers plan routes from a screen all day. I built the charting library behind an analytics dashboard used by 40,000 accounts, and I want to make that kind of screen for people who read it under pressure.",
    },
    { question: "What is your notice period?", answer: "One month." },
  ],
  job: {
    language: "en",
    text: [
      "Saltmarsh Freight moves containers between the ports of the north of England and the rest of Europe.",
      "You will lead the front end of the planning tool our dispatchers use all day, from the map of live loads to the reports they send to customers.",
    ],
  },
  events: [
    { kind: "saved", at: november(24, 10, 15) },
    { kind: "applied", at: november(27, 16, 30) },
  ],
};

const larkfield: Kept = {
  id: "larkfield",
  role: "Frontend Engineer",
  company: "Larkfield Health",
  location: "Remote, UK",
  route: "board",
  status: "applied",
  changed: november(26, 10, 12),
  siteConfirmed: false,
  cv: { file: "Maya-Haddad-CV-Larkfield.pdf", whose: "madePdf", ...usedCv("frontend") },
  answers: [
    {
      question: "Have you built software for healthcare before?",
      answer:
        "Yes. At Corvid Studio I built the booking flow for 30 dental clinics, used by 12,000 patients a month.",
    },
  ],
  job: {
    language: "en",
    text: [
      "Larkfield Health runs the app that 200 GP surgeries use to book and remind patients.",
      "You will build the screens patients see, and make them work with screen readers and on old phones.",
    ],
  },
  events: [
    { kind: "saved", at: november(25, 9, 30) },
    { kind: "applied", at: november(26, 10, 12) },
  ],
};

const rimal: Kept = {
  id: "rimal",
  role: "مهندسة واجهات أمامية",
  company: "رمال للبرمجيات",
  location: "دبي",
  route: "site",
  status: "applied",
  changed: november(23, 13, 45),
  site: "apply.workable.com",
  siteConfirmed: true,
  salary: { low: 300_000, high: 360_000, currency: "AED" },
  cv: { file: "Maya-Haddad-CV-Rimal.pdf", whose: "madePdf", ...usedCv("frontend-ar") },
  answers: [
    {
      question: "لماذا تريدين الانضمام إلى رمال للبرمجيات؟",
      answer:
        "لأن منتجاتكم تُكتب بالعربية والإنجليزية معًا، وأنا أبني منذ سنوات واجهات تعمل في الاتجاهين.",
    },
    { question: "ما مدة الإشعار لديك؟", answer: "شهر واحد." },
  ],
  job: {
    language: "ar",
    text: [
      "تبني رمال للبرمجيات أنظمة الحجز لشركات الطيران الصغيرة في الخليج.",
      "ستعملين على واجهة الحجز وعلى مكتبة المكوّنات التي يستخدمها فريقان، بالعربية والإنجليزية.",
    ],
  },
  events: [
    { kind: "saved", at: november(21, 11, 0) },
    { kind: "applied", at: november(23, 13, 45) },
  ],
};

const copperleaf: Kept = {
  id: "copperleaf",
  role: "UI Developer",
  company: "Copperleaf Studio",
  location: "Leeds",
  route: "email",
  status: "applied",
  changed: november(19, 9, 5),
  siteConfirmed: false,
  cv: { file: "Maya-Haddad-CV-Copperleaf.pdf", whose: "madePdf", ...usedCv("frontend") },
  postingClosed: november(28, 7, 40),
  answers: [],
  job: {
    language: "en",
    text: [
      "Copperleaf Studio designs and builds websites for museums and theatres in the north of England.",
      "Send a CV and two links to work you are proud of to studio@copperleaf.example.",
    ],
  },
  events: [
    { kind: "saved", at: november(17, 14, 20) },
    { kind: "applied", at: november(19, 9, 5) },
  ],
};

const pebblestone: Kept = {
  id: "pebblestone",
  role: "Frontend Engineer, Payments",
  company: "Pebblestone Finance",
  location: "London, hybrid",
  route: "site",
  status: "interview",
  changed: november(30, 15, 0),
  site: "job-boards.greenhouse.io",
  siteConfirmed: true,
  salary: { low: 80_000, high: 95_000, currency: "GBP" },
  cv: { file: "Maya-Haddad-CV-Pebblestone.pdf", whose: "madePdf", ...usedCv("payments") },
  answers: [
    {
      question: "Describe a time you made a payment flow safer.",
      answer:
        "At Lumen Atlas I moved card entry to the payment provider's hosted fields, which took our checkout out of PCI DSS scope for stored card data.",
    },
    { question: "Are you legally authorised to work in the UK?", answer: "Yes." },
  ],
  job: {
    language: "en",
    text: [
      "Pebblestone Finance lends to small shops and pays out the same day.",
      "You will build the screens where shop owners apply, sign and repay, with the payments team.",
    ],
  },
  events: [
    { kind: "saved", at: november(13, 9, 40) },
    { kind: "applied", at: november(16, 17, 20) },
    { kind: "moved", at: november(30, 15, 0), to: "interview" },
  ],
};

const hollowfern: Kept = {
  id: "hollowfern",
  role: "React Developer",
  company: "Hollowfern Games",
  location: "Remote",
  route: "board",
  status: "archived",
  changed: november(12, 11, 40),
  siteConfirmed: false,
  answers: [],
  job: {
    language: "en",
    text: [
      "Hollowfern Games makes a puzzle game for phones.",
      "You will build the game's shop and settings screens in React Native.",
    ],
  },
  events: [
    { kind: "saved", at: november(10, 20, 15) },
    { kind: "moved", at: november(12, 11, 40), to: "archived" },
  ],
};

export const OTHERS: readonly Kept[] = [
  tidewell,
  quillmark,
  saltmarsh,
  larkfield,
  rimal,
  copperleaf,
  pebblestone,
  hollowfern,
];

/** The record of an application that is not in progress, or none. */
export function findKept(id: string | undefined): Kept | undefined {
  return OTHERS.find((kept) => kept.id === id);
}
