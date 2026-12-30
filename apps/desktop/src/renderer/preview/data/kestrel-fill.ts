// Made-up: Kestrel Maps' application at the states of the fill turn that no approved picture showed,
// drawn on 2026-12-03 while the owner was away (PROGRESS, Questions 14): the turn at work on the
// form, the person's Take control in the middle of it, the agent's handoff when the form goes on
// only after a button the person presses, and a question about this job only, whose answer the
// person may not save (Questions 15). On 2026-12-04, a form the page sent with no press of the
// person's, held by ApplyCalm, and the same form once the person pressed Send it (Next 14). Then
// the same form not sent, as Hand back dropped it and the agent's next turn began. Then the same
// form with no answer from the site after Send it let it go. On 2026-12-07, the turn after Hand
// back, run by the agent the person picked in the message box (T3_FEATURES row 68).
import type { AgentWords, Application, FeedItem, StepRow, Tab, WebPage } from "../model.ts";
import type { RunState } from "./kestrel-run.ts";
import { KESTREL_APPROVED } from "./kestrel-run.ts";
import { OWN_CODEX, WORK_CODEX } from "./providers.ts";
import { at, EMAIL, PHONE } from "./time.ts";

// Hyphens would let Chromium wrap the id even without the feed's long-word styling.
export const LONG_MODEL_ID = "demoassistantcustomlongcontextpreviewextendededition";
const LONG_CODEX: AgentWords = { ...WORK_CODEX, model: LONG_MODEL_ID };

const FORM_TAB: Tab = {
  name: "Frontend Engineer, Maps - Kestrel Maps",
  host: "apply.workable.com",
  path: "/kestrel-maps/j/frontend-maps",
};
const CAREERS_TAB: Tab = {
  name: "Careers · Kestrel Maps",
  host: "kestrelmaps.com",
  path: "/careers",
};
/** The sign-in window the form opens, as a tab of its own after the form's (ARCHITECTURE §4.5). */
const SIGN_IN_TAB: Tab = {
  name: "Sign in · Kestrel Maps",
  host: "accounts.kestrelmaps.com",
  path: "/sign-in",
};
const signInPage: WebPage = {
  language: "en",
  company: "Kestrel Maps",
  heading: "Sign in to apply",
  place: "Your Kestrel Maps careers account",
  fields: [
    { name: "Email", value: EMAIL, kind: "text" },
    { name: "Password", value: "", kind: "text" },
  ],
  submit: "Sign in",
};

/** The first page of Kestrel's form on Workable, its fields filled as far as `filled` goes. */
const formPage = (filled: number): WebPage => {
  const fields = [
    { name: "First name", value: "Maya", kind: "text" as const },
    { name: "Last name", value: "Haddad", kind: "text" as const },
    { name: "Email", value: EMAIL, kind: "text" as const },
    { name: "Phone", value: PHONE, kind: "text" as const },
    { name: "Resume/CV", value: "resume.pdf", kind: "file" as const },
  ];
  return {
    language: "en",
    company: "Kestrel Maps",
    heading: "Frontend Engineer, Maps",
    place: "Lisbon or remote",
    fields: fields.map((field, index) => (index < filled ? field : { ...field, value: "" })),
    submit: "Next",
  };
};

/** The form's next page, once the form the person sent with Send it has left. */
const questionsPage: WebPage = {
  language: "en",
  company: "Kestrel Maps",
  heading: "Frontend Engineer, Maps",
  place: "Questions",
  fields: [
    { name: "Why do you want to work at Kestrel Maps?", value: "", kind: "long" },
    { name: "Notice period", value: "", kind: "text" },
  ],
  submit: "Next",
};

const opened: StepRow = {
  at: at(11, 19),
  step: "openedForm",
  detail: "apply.workable.com/kestrel-maps/j/frontend-maps",
};
const filledThree: StepRow = {
  at: at(11, 19),
  step: "filledFields",
  detail: "First name, Last name, Email",
};
const filledFour: StepRow = { ...filledThree, detail: "First name, Last name, Email, Phone" };
const attached: StepRow = { at: at(11, 20), step: "attachedCv", detail: "resume.pdf" };

/** The fill turn has the tab: Kestrel's application after Approve CV, on its form. */
const onForm: Application = {
  ...KESTREL_APPROVED,
  route: "site",
  changed: at(11, 19),
  tabs: [FORM_TAB, CAREERS_TAB],
};

const HANDOFF: FeedItem = {
  kind: "agent",
  at: at(11, 20),
  text: {
    en: "I filled your name, email and phone and attached your CV. The form goes on after Next, which only you press. Press Next, then Hand back, and I fill the next page.",
    ar: "ملأت اسمك وبريدك وهاتفك وأرفقت سيرتك الذاتية. يتابع النموذج بعد زر Next، ولا يضغطه إلا أنت. اضغط Next، ثم «إعادة التحكم للوكيل»، فأملأ الصفحة التالية.",
  },
};

/** The page sent its form once the agent chose a country, and ApplyCalm held it. */
const HELD: Extract<FeedItem, { kind: "held" }> = {
  kind: "held",
  at: at(11, 20),
  site: "apply.workable.com",
  form: "b6f1c2",
};
const chose: StepRow = { at: at(11, 20), step: "filledFields", detail: "Country" };

const WHY: FeedItem = {
  kind: "question",
  at: at(11, 20),
  question: "Why do you want to work at Kestrel Maps?",
  draft:
    "I have built map and chart screens that people read at a glance for five years, and your delivery maps are that work for couriers on the move.",
  saved: false,
  saveable: false,
};

function filling(fields: StepRow): RunState {
  return {
    unread: false,
    application: {
      ...onForm,
      agentDriving: true,
      page: formPage(3),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 41, steps: [opened, fields], live: true },
      ],
    },
  };
}

const KESTREL_FILL: Readonly<Record<string, RunState>> = {
  filling: filling(filledThree),
  fillingUnnamed: filling({ at: filledThree.at, step: "filledFields" }),
  fillingNamed: filling({
    ...filledThree,
    detail:
      "Which of the projects in your portfolio best shows your experience with maps and routing?",
  }),
  took: {
    unread: false,
    application: {
      ...onForm,
      agentDriving: false,
      handBack: true,
      page: formPage(3),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
      ],
    },
  },
  // Drawn on 2026-12-03 while the owner was away (PROGRESS, Questions 22): after Take control,
  // the person downloads the benefits page's PDF, then a file that does not come whole.
  downloaded: {
    unread: false,
    application: {
      ...onForm,
      agentDriving: false,
      handBack: true,
      page: formPage(3),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
        { kind: "download", at: at(11, 21), file: "kestrel-benefits.pdf", kept: true },
        { kind: "download", at: at(11, 22), file: "team-handbook.pdf", kept: false },
      ],
    },
  },
  // Drawn on 2026-12-03 while the owner was away (PROGRESS, Questions 23): after Take control,
  // the person presses the form's sign-in, whose window opens as a tab after the form's and shows.
  popup: {
    unread: false,
    application: {
      ...onForm,
      agentDriving: false,
      handBack: true,
      tabs: [FORM_TAB, SIGN_IN_TAB],
      shownTab: 1,
      page: signInPage,
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
      ],
    },
  },
  // Drawn on 2026-12-07 while the owner was away: after Take control, the person picked their Work
  // account, another model, high reasoning and Fast, then pressed Hand back.
  agent: {
    unread: false,
    application: {
      ...onForm,
      agentDriving: true,
      page: formPage(4),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
        { kind: "tookOver", at: at(11, 21), from: OWN_CODEX, to: WORK_CODEX },
        {
          kind: "run",
          at: at(11, 21),
          seconds: 9,
          steps: [{ ...filledFour, at: at(11, 21) }],
          live: true,
        },
      ],
    },
  },
  // Drawn on 2026-12-09 while the owner was away (PROGRESS, Questions 68): a turn later, on the
  // same account, the person picked low reasoning and Standard speed, and sent a message.
  reasoning: {
    unread: false,
    application: {
      ...onForm,
      page: formPage(4),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
        { kind: "tookOver", at: at(11, 21), from: OWN_CODEX, to: WORK_CODEX },
        { kind: "run", at: at(11, 21), seconds: 9, steps: [{ ...filledFour, at: at(11, 21) }] },
        {
          kind: "tookOver",
          at: at(11, 23),
          from: WORK_CODEX,
          to: { ...WORK_CODEX, effort: "low", serviceTier: "default" },
          changed: ["effort", "speed"],
        },
        { kind: "run", at: at(11, 23), seconds: 4, steps: [], live: true },
      ],
    },
  },
  longModel: {
    unread: false,
    application: {
      ...onForm,
      page: formPage(4),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 47, steps: [opened, filledThree] },
        { kind: "ended", at: at(11, 20), reason: "tookControl" },
        { kind: "tookOver", at: at(11, 21), from: OWN_CODEX, to: LONG_CODEX },
        { kind: "run", at: at(11, 21), seconds: 9, steps: [{ ...filledFour, at: at(11, 21) }] },
        {
          kind: "tookOver",
          at: at(11, 23),
          from: LONG_CODEX,
          to: { ...WORK_CODEX, effort: "low", serviceTier: "default" },
          changed: ["model", "effort", "speed"],
        },
        { kind: "run", at: at(11, 23), seconds: 4, steps: [], live: true },
      ],
    },
  },
  handedOver: {
    unread: false,
    application: {
      ...onForm,
      status: "needsYou",
      waiting: "form",
      changed: at(11, 20),
      agentDriving: false,
      handBack: true,
      page: formPage(5),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 84, steps: [opened, filledFour, attached] },
        HANDOFF,
      ],
    },
  },
  held: {
    unread: false,
    application: {
      ...onForm,
      status: "needsYou",
      waiting: "form",
      changed: at(11, 20),
      agentDriving: false,
      handBack: true,
      page: formPage(5),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 62, steps: [opened, filledFour, attached, chose] },
        HELD,
      ],
    },
  },
  heldSent: {
    unread: false,
    application: {
      ...onForm,
      status: "needsYou",
      waiting: "form",
      changed: at(11, 20),
      agentDriving: false,
      handBack: true,
      page: questionsPage,
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 62, steps: [opened, filledFour, attached, chose] },
        { ...HELD, sent: at(11, 20) },
      ],
    },
  },
  heldNoAnswer: {
    unread: false,
    application: {
      ...onForm,
      status: "needsYou",
      waiting: "form",
      changed: at(11, 20),
      agentDriving: false,
      handBack: true,
      page: formPage(5),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 62, steps: [opened, filledFour, attached, chose] },
        { ...HELD, noAnswer: at(11, 20) },
      ],
    },
  },
  heldNotSent: {
    unread: false,
    application: {
      ...onForm,
      changed: at(11, 20),
      agentDriving: true,
      page: formPage(5),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 62, steps: [opened, filledFour, attached, chose] },
        { ...HELD, notSent: at(11, 20) },
        { kind: "run", at: at(11, 20), seconds: 6, steps: [], live: true },
      ],
    },
  },
  asked: {
    unread: false,
    application: {
      ...onForm,
      status: "needsYou",
      waiting: "question",
      changed: at(11, 20),
      agentDriving: false,
      page: formPage(5),
      feed: [
        ...onForm.feed,
        { kind: "run", at: at(11, 19), seconds: 84, steps: [opened, filledFour, attached] },
        WHY,
      ],
    },
  },
};

/** The state of Kestrel's fill the preview's address names, or none for a name it does not draw. */
export const kestrelFill = (variant: string): RunState | undefined =>
  Object.hasOwn(KESTREL_FILL, variant) ? KESTREL_FILL[variant] : undefined;
