// Made-up: Kestrel Maps' application at the states of the run a job link starts that no approved
// picture showed, drawn for the owner on 2026-12-02: the run at work before it read the job, Codex
// not signed in, the person's Stop, the site the person turned down,
// and the question about another provider before the first run. Drawn on 2026-12-03, after the
// person's yes: no CV to propose, and the fit card the person skipped. Drawn the same day, after
// Tailor and fill: the CV changes with the skills in a new order, a CV the agent left as it was,
// and a PDF that was not saved after Approve CV. Drawn on 2026-12-03 while the owner was away: the
// fit card the person skipped, once they moved the application back to In progress (Next 13).
// Drawn on 2026-12-09 while the owner was away (PROGRESS, Questions 68): a long message of the
// person, cut with a fade, and three they sent one after another.
import type { Application, CvSection, FeedItem, StepRow } from "../model.ts";
import { CVS } from "./cvs.ts";
import { OTHER_PROVIDER } from "./import.ts";
import { kestrel } from "./kestrel.ts";
import { at } from "./time.ts";

/** A state of the run, and whether the agent has read the job yet. */
export interface RunState {
  readonly application: Application;
  /** The job is not read, so the page names it "New application" and no company. */
  readonly unread: boolean;
}

const LINK = "https://kestrelmaps.com/careers/frontend-maps";
const sent: FeedItem = { kind: "person", at: at(11, 9), text: LINK };
const opened: StepRow = {
  at: at(11, 9),
  step: "openedJob",
  detail: "kestrelmaps.com/careers/frontend-maps",
};
const JOB_TAB = {
  name: "Frontend Engineer, Maps · Kestrel Maps",
  host: "kestrelmaps.com",
  path: "/careers/frontend-maps",
};

const { site: _site, route: _route, location: _location, waiting: _waiting, ...known } = kestrel;
/** Before the agent reads the job: no site, route or place, and nothing waits on the person. */
const unread: Application = {
  ...known,
  status: "inProgress",
  changed: at(11, 9),
  agentDriving: false,
  tabs: [JOB_TAB],
};

const { page: _page, ...pageless } = unread;
/** Before the agent opens any page. */
const blank: Application = { ...pageless, tabs: [] };

const ANSWERED: FeedItem = {
  kind: "site",
  at: at(11, 14),
  address: "apply.workable.com/kestrel-maps/j/frontend-maps",
  answer: "no",
};
/** After Not this site: no site, and no route, which the person's no withdrew. */
const { site: _asked, waiting: _asking, route: _withdrawn, ...read } = kestrel;

/** After the person's yes on the site card: nothing waits on them. */
const { waiting: _confirming, ...confirmedSite } = kestrel;
const CONFIRMED: FeedItem = {
  kind: "site",
  at: at(11, 12),
  address: "apply.workable.com/kestrel-maps/j/frontend-maps",
  answer: "yes",
};
// Long enough to stand twice as tall as the cut in the widest feed. Its last part names the
// night shifts, which a message after it names too, for find.
const NOTES = [
  "Before you fill this one in, here is what my CV does not say well.",
  "At Lumen Atlas I led the rewrite of the map renderer, and the part I am proudest of is the tile cache: it cut the first paint on slow phones from four seconds to under one, and it is the reason the delivery team could drop their own map.",
  "I also ran the move from our own build scripts to a shared pipeline, which nobody asked for and everybody uses now.",
  "Kestrel's posting talks about offline maps a lot. I have not shipped offline maps, but I built the download manager for our field app, with resumable downloads and a storage budget, so say that and do not claim more.",
  "If they ask why I am leaving, the honest answer is that the team was folded into another product and the map work stopped. Keep it that short.",
  "On salary, give the range from my saved answers and nothing else.",
  "They may ask about on-call. I did a year of it at Lumen Atlas, one week in six, and I would do it again, but I would rather not work night shifts every week.",
].join(" ");
const afterNotes = (text: string, minute: number): FeedItem => ({
  kind: "person",
  at: at(11, minute),
  text,
});

const SKIPPED: FeedItem = {
  kind: "fit",
  at: at(11, 14),
  cv: "frontend",
  chosen: false,
  skipped: true,
  cvs: CVS,
  reasons: [
    {
      en: "It leads with the map renderer you built, which this team owns",
      ar: "تبدأ بمحرّك الخرائط الذي بنيتِه، وهو من عمل هذا الفريق",
    },
    { en: "It is in English, like the posting", ar: "مكتوبة بالإنجليزية، مثل الإعلان" },
  ],
  strengths: [
    { en: "Four years on a map renderer in WebGL", ar: "أربع سنوات في محرّك خرائط بتقنية WebGL" },
    { en: "Routes drawn for couriers in 12 cities", ar: "مسارات رسمتِها للسائقين في 12 مدينة" },
  ],
  gaps: [{ en: "No work on a route editor yet", ar: "لا عمل بعد على محرّر للمسارات" }],
};

const { skipped: _skipped, ...asProposed } = SKIPPED;
const CHOSEN: FeedItem = { ...asProposed, chosen: true };
const REOPENED: FeedItem = { ...asProposed, reopened: true };
const MAPS = "Lumen Atlas · Map renderer";
const SUMMARY_WAS = "Frontend engineer with seven years of experience building web apps.";
const SKILLS_WAS = "React · TypeScript · Design systems · WebGL";
const MAP_VIEW_WAS = "Built the map view for the analytics dashboard.";
const CORVID: CvSection = {
  heading: "Corvid Studio · Frontend engineer · 2019 to 2022",
  lines: [{ text: "Built the booking flow for a chain of dental clinics." }],
};
/** The CV the person chose, before any change. */
const AS_IT_WAS: readonly CvSection[] = [
  { heading: "Summary", lines: [{ text: SUMMARY_WAS }] },
  { heading: "Skills", lines: [{ text: SKILLS_WAS }] },
  {
    heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
    lines: [{ text: MAP_VIEW_WAS }, { text: "Led the design system used by four product teams." }],
  },
  CORVID,
];
/** The changes the tailoring turn kept: the summary, the skills' order and one line rewritten. */
const changed = (keepSkills: boolean): readonly CvSection[] => [
  {
    heading: "Summary",
    lines: [
      {
        was: SUMMARY_WAS,
        text: "Frontend engineer with seven years of experience, four of them on a map renderer couriers read in 12 cities.",
        change: { kind: "rewritten", source: MAPS, kept: true },
      },
    ],
  },
  {
    heading: "Skills",
    lines: [
      {
        was: SKILLS_WAS,
        text: "WebGL · TypeScript · React · Design systems",
        change: { kind: "rewritten", source: MAPS, kept: keepSkills },
      },
    ],
  },
  {
    heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
    lines: [
      {
        was: MAP_VIEW_WAS,
        text: "Built the map renderer in WebGL that couriers in 12 cities read on their phones.",
        change: { kind: "rewritten", source: MAPS, kept: true },
      },
      { text: "Led the design system used by four product teams." },
    ],
  },
  CORVID,
];
const wrote: StepRow = { at: at(11, 19), step: "wroteCv" };
const TAILORING: FeedItem = { kind: "run", at: at(11, 16), seconds: 212, steps: [wrote] };
const cvCard = (
  sections: readonly CvSection[],
  {
    saveFailed = false,
    approvedAt,
  }: { readonly saveFailed?: boolean; readonly approvedAt?: Date } = {},
): FeedItem => ({
  kind: "cv",
  language: "en",
  at: at(11, 19),
  name: "Maya Haddad",
  headline: "Frontend engineer",
  sections,
  ...(saveFailed ? { saveFailed: true } : {}),
  ...(approvedAt === undefined ? {} : { approvedAt }),
});
/** After Tailor and fill: the CV the tailoring turn changed waits on the person. */
const tailoredOf = (card: FeedItem): Application => ({
  ...confirmedSite,
  siteConfirmed: true,
  status: "needsYou",
  waiting: "cvChanges",
  changed: at(11, 19),
  feed: [
    ...kestrel.feed.slice(0, -1),
    CONFIRMED,
    { kind: "run", at: at(11, 13), seconds: 38, steps: [] },
    CHOSEN,
    TAILORING,
    card,
  ],
});

const { waiting: _reviewing, ...reviewed } = tailoredOf(cvCard(changed(true)));
/** After Approve CV: the card approved, and the tailoring run's line names the saved PDF. */
export const KESTREL_APPROVED: Application = {
  ...reviewed,
  status: "inProgress",
  feed: [
    ...reviewed.feed.slice(0, -2),
    {
      kind: "run",
      at: at(11, 16),
      seconds: 212,
      steps: [wrote, { at: at(11, 19), step: "savedPdf", detail: "resume.pdf" }],
    },
    cvCard(changed(true), { approvedAt: at(11, 19) }),
  ],
};

const KESTREL_RUN: Readonly<Record<string, RunState>> = {
  reading: {
    unread: true,
    application: {
      ...unread,
      agentDriving: true,
      agentReads: true,
      feed: [sent, { kind: "run", at: at(11, 9), seconds: 6, steps: [opened], live: true }],
    },
  },
  failed: {
    unread: true,
    application: {
      ...blank,
      feed: [sent, { kind: "ended", at: at(11, 9), reason: "signedOut" }],
    },
  },
  stopped: {
    unread: true,
    application: {
      ...unread,
      feed: [
        sent,
        { kind: "run", at: at(11, 9), seconds: 14, steps: [opened] },
        { kind: "ended", at: at(11, 9), reason: "byPerson" },
      ],
    },
  },
  refused: {
    unread: false,
    application: {
      ...read,
      status: "inProgress",
      changed: at(11, 14),
      feed: [...kestrel.feed.slice(0, -1), ANSWERED],
    },
  },
  nocv: {
    unread: false,
    application: {
      ...confirmedSite,
      siteConfirmed: true,
      status: "inProgress",
      changed: at(11, 13),
      feed: [
        ...kestrel.feed.slice(0, -1),
        CONFIRMED,
        { kind: "ended", at: at(11, 13), reason: "noCv" },
      ],
    },
  },
  skipped: {
    unread: false,
    application: {
      ...confirmedSite,
      siteConfirmed: true,
      status: "archived",
      changed: at(11, 15),
      feed: [
        ...kestrel.feed.slice(0, -1),
        CONFIRMED,
        { kind: "run", at: at(11, 13), seconds: 38, steps: [] },
        SKIPPED,
      ],
    },
  },
  movedBack: {
    unread: false,
    application: {
      ...confirmedSite,
      siteConfirmed: true,
      waiting: "fit",
      status: "inProgress",
      changed: at(11, 40),
      feed: [
        ...kestrel.feed.slice(0, -1),
        CONFIRMED,
        { kind: "run", at: at(11, 13), seconds: 38, steps: [] },
        REOPENED,
      ],
    },
  },
  messages: {
    unread: false,
    application: {
      ...confirmedSite,
      siteConfirmed: true,
      status: "inProgress",
      changed: at(11, 17),
      feed: [
        ...kestrel.feed.slice(0, -1),
        CONFIRMED,
        afterNotes(NOTES, 13),
        { kind: "run", at: at(11, 13), seconds: 38, steps: [] },
        afterNotes("One more thing: I can start in March.", 16),
        afterNotes("And night shifts are fine in a release week.", 16),
        afterNotes("Use the CV named Frontend.", 17),
        { kind: "run", at: at(11, 17), seconds: 6, steps: [], live: true },
      ],
    },
  },
  tailored: { unread: false, application: tailoredOf(cvCard(changed(true))) },
  unchanged: { unread: false, application: tailoredOf(cvCard(AS_IT_WAS)) },
  notSaved: {
    unread: false,
    application: tailoredOf(cvCard(changed(false), { saveFailed: true })),
  },
  provider: {
    unread: true,
    application: {
      ...blank,
      feed: [sent, { kind: "provider", at: at(11, 9), provider: OTHER_PROVIDER }],
    },
  },
};

/** The state of Kestrel's run the preview's address names, or none for a name it does not draw. */
export const kestrelRun = (variant: string): RunState | undefined =>
  Object.hasOwn(KESTREL_RUN, variant) ? KESTREL_RUN[variant] : undefined;
