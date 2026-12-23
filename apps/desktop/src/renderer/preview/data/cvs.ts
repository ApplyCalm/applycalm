// Made-up: Maya's three CVs, each built on her one profile. Each was last used by the latest
// fit card that chose it.
import type { UsedCv } from "../cv-model.ts";
import type { Cv } from "../model.ts";
import { at } from "./time.ts";

const LUMEN = "Lumen Atlas · Senior frontend engineer · 2022 to now";
const CORVID = "Corvid Studio · Frontend engineer · 2019 to 2022";

export const CVS: readonly Cv[] = [
  {
    id: "frontend",
    name: "Frontend",
    language: "en",
    headline: "Senior frontend engineer",
    summary: "Frontend engineer with seven years of experience building web apps.",
    sections: [
      {
        heading: LUMEN,
        lines: [
          {
            entry: "charting-library",
            text: "Built React components for the analytics dashboard.",
          },
          {
            entry: "checkout",
            text: "Moved card entry to the payment provider's hosted fields.",
          },
        ],
      },
      {
        heading: CORVID,
        lines: [
          {
            entry: "clinic-booking",
            text: "Built the booking flow for a chain of dental clinics.",
          },
          {
            entry: "storefront",
            text: "Maintained the jQuery storefront for a furniture retailer.",
          },
        ],
      },
    ],
    lastUsed: at(10, 15),
  },
  {
    id: "payments",
    name: "Payments",
    language: "en",
    headline: "Frontend engineer, payments",
    summary:
      "Frontend engineer who builds checkouts and payment screens, with seven years of React and TypeScript.",
    sections: [
      {
        heading: LUMEN,
        lines: [
          {
            entry: "checkout",
            text: "Built the checkout and the order history, and moved card entry to the payment provider's hosted fields.",
          },
          {
            entry: "charting-library",
            text: "Built the charting library behind the analytics dashboard.",
          },
        ],
      },
      {
        heading: CORVID,
        lines: [
          {
            entry: "clinic-booking",
            text: "Built the booking flow for a chain of dental clinics.",
          },
        ],
      },
    ],
    lastUsed: at(10, 44),
  },
  {
    id: "frontend-ar",
    name: "واجهات أمامية",
    language: "ar",
    headline: "مطوّرة واجهات أمامية أولى",
    summary: "مطوّرة واجهات أمامية منذ سبع سنوات، أبني واجهات تعمل بالعربية والإنجليزية.",
    sections: [
      {
        heading: "لومن أطلس · مطوّرة واجهات أمامية أولى · 2022 حتى الآن",
        lines: [
          { entry: "charting-library", text: "بنيت مكوّنات React للوحة التحليلات." },
          {
            entry: "accessibility-audits",
            text: "أجريت تدقيقات لإمكانية الوصول في لوحة التحليلات وفق WCAG 2.2 AA.",
          },
        ],
      },
      {
        heading: "كورفيد ستوديو · مطوّرة واجهات أمامية · 2019 حتى 2022",
        lines: [{ entry: "clinic-booking", text: "بنيت مسار الحجز لسلسلة من عيادات الأسنان." }],
      },
    ],
    lastUsed: at(11, 6),
  },
];

/** The name a CV prints at its top, in the CV's own language. */
export const PRINTED_NAME = { en: "Maya Haddad", ar: "مايا حداد" } as const;

/** One of the person's CVs, or none. */
export function findCv(id: string): Cv | undefined {
  return CVS.find((cv) => cv.id === id);
}

/** The CV an application names. The data tests hold that each one exists. */
export function cvOf(id: string): Cv {
  const cv = findCv(id);
  if (cv === undefined) throw new Error(`The preview has no CV "${id}"`);
  return cv;
}

/** CV `from` as an application uses it, in the first version made for its job. */
export const usedCv = (from: string): UsedCv => ({ from, name: cvOf(from).name, version: 1 });
