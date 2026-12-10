// Made-up: an application where the agent asks the person to confirm the employer's site.
import type { Application } from "../model.ts";
import { at } from "./time.ts";

const FORM = "apply.workable.com/kestrel-maps/j/frontend-maps";

export const kestrel: Application = {
  id: "kestrel",
  role: "Frontend Engineer, Maps",
  company: "Kestrel Maps",
  site: "apply.workable.com",
  siteConfirmed: false,
  route: "board",
  status: "needsYou",
  waiting: "site",
  changed: at(11, 12),
  location: "Lisbon or remote",
  agentDriving: false,
  tabs: [
    {
      name: "Frontend Engineer, Maps - Kestrel Maps",
      host: "apply.workable.com",
      path: "/kestrel-maps/j/frontend-maps",
    },
    { name: "Careers · Kestrel Maps", host: "kestrelmaps.com", path: "/careers" },
  ],
  page: {
    language: "en",
    company: "Kestrel Maps",
    heading: "Frontend Engineer, Maps",
    place: "Lisbon or remote",
    intro: [
      "Kestrel Maps draws the delivery maps that couriers in 40 cities read on their phones.",
      "You will work on the map renderer and the route editor, with two other front-end engineers.",
    ],
    fields: [],
  },
  feed: [
    {
      kind: "run",
      at: at(11, 9),
      seconds: 156,
      steps: [
        { at: at(11, 9), step: "openedJob", detail: "kestrelmaps.com/careers/frontend-maps" },
        { at: at(11, 10), step: "readJob" },
        { at: at(11, 11), step: "foundApplyPage", detail: FORM },
      ],
    },
    {
      kind: "agent",
      at: at(11, 12),
      text: {
        en: "The job board and Kestrel Maps' own careers page both link to this form on Workable, so I think it is the employer's. Check the address before I fill it.",
        ar: "موقع الوظائف وصفحة الوظائف لدى Kestrel Maps يشيران كلاهما إلى هذا النموذج على Workable، لذلك أظنه نموذج جهة العمل. تحقّقي من العنوان قبل أن أملأه.",
      },
    },
    { kind: "site", at: at(11, 12), address: FORM, domain: "apply.workable.com" },
  ],
};
