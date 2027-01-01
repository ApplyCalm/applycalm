// A phone with a form of My profile open, against the real connection. The test plays the computer.
// Made-up data only (AGENTS.md, rule 8).
import { type CallName, FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import type {
  PhoneProfile,
  PhoneProfileRow,
  ProfileChange,
} from "@applycalm/core/phone-link/profile";
import type { FormOf } from "../../src/profile/forms.ts";
import { type FormDone, type FormShown, OpenForm } from "../../src/profile/open-form.ts";
import { allowed } from "../jobs/cv-here.ts";
import { callTo } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { type Here, here } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";

const PROFILE_CALLS = [
  ...FIRST_CALLS,
  "getProfile",
  "profileRow",
  "saveContact",
  "savePreferences",
  "saveJob",
  "saveJobWork",
  "saveEntry",
  "saveStudy",
  "saveCertification",
  "removeFromProfile",
];
const mark = (letter: string) => letter.repeat(64);

export const PROFILE: PhoneProfile = {
  contact: {
    name: "Rana Example",
    email: "rana@example.com",
    links: ["example.com/rana"],
    rightToWork: [],
    languages: ["Arabic, native"],
  },
  preferences: {
    roles: ["Cartographer"],
    places: [],
    remote: true,
    salary: { low: 30_000, currency: "GBP", per: "month" },
  },
  marks: { contact: mark("a"), preferences: mark("b") },
  jobs: [
    {
      id: "1",
      company: "Sample Geo",
      role: "Cartographer",
      from: 2021,
      work: true,
      entries: [{ id: "2", name: "Night map" }],
    },
  ],
  others: [{ id: "3", name: "Trail map", company: "Hill Club" }],
  studies: [{ id: "4", what: "BSc Geography", where: "Northgate College", to: 2019 }],
  certifications: [{ id: "5", name: "Chartered", issuer: "Map Board", year: 2020 }],
};
export const JOB = {
  kind: "job",
  id: "1",
  company: "Sample Geo",
  role: "Cartographer",
  from: 2021,
  text: "Drew train routes.\r\nChecked them.",
  skills: ["QGIS", "Maps, by hand"],
  entries: [{ id: "2", name: "Night map" }],
  mark: mark("c"),
  removal: { mark: mark("d"), cvs: [{ id: "7", name: "Maps" }] },
} as const satisfies PhoneProfileRow;
export const ENTRY = {
  kind: "entry",
  id: "2",
  name: "Night map",
  text: "Drew it.",
  skills: ["Ink"],
  company: "Sample Geo",
  job: { id: "1", role: "Cartographer" },
  useInCvs: true,
  mark: mark("e"),
  removal: { mark: mark("f"), cvs: [{ id: "7", name: "Maps" }] },
} as const satisfies PhoneProfileRow;
export const STUDY = {
  kind: "study",
  ...PROFILE.studies[0],
  id: "4",
  what: "BSc Geography",
  where: "Northgate College",
  mark: mark("1"),
  removal: { mark: mark("2"), cvs: [] },
} as const satisfies PhoneProfileRow;

/** A phone that is allowed by a computer with the calls on the profile. */
export const knows = (at: Here) => allowed(at, PROFILE_CALLS);

/** The phone comes back after its connection ended. */
export async function returns(at: Here): Promise<Guest> {
  at.link.back();
  at.link.front();
  const guest = await at.computer.guest(2);
  await guest.end.allow({ ...at.computer.place, calls: PROFILE_CALLS });
  await until(() => at.link.isOpen());
  return guest;
}

type Answered = PhoneProfile | PhoneProfileRow | ProfileChange | null;

/** Answers the `count`th call of `name` that `guest` hears, and gives what it asked. */
export async function answers(
  guest: Guest,
  [name, count]: readonly [CallName, number],
  value: Answered,
) {
  const call = await callTo(guest, name, count);
  await guest.end.send({ type: "answer", id: call.id, done: true, value });
  return call.input;
}

interface Opened {
  readonly at: Here;
  readonly guest: Guest;
  readonly form: OpenForm;
  readonly done: readonly FormDone[];
  readonly shown: (fits: (shown: FormShown) => boolean) => Promise<FormShown>;
}

/** Runs `body` with the form `of` before the person, which opened with `value`. */
export const openedForm = (
  [of, value]: readonly [FormOf, PhoneProfile | PhoneProfileRow],
  body: (open: Opened) => Promise<void>,
): Promise<void> =>
  here(async (at) => {
    const guest = await knows(at);
    const done: FormDone[] = [];
    const form = new OpenForm(of, at.link, (how) => done.push(how));
    at.link.listen(form.follow);
    const close = form.listen(() => undefined);
    const shown = (fits: (shown: FormShown) => boolean) =>
      until(() => (fits(form.shown()) ? form.shown() : undefined));
    try {
      await answers(guest, ["kind" in value ? "profileRow" : "getProfile", 1], value);
      await shown(({ draft }) => draft !== undefined);
      await body({ at, guest, form, done, shown });
    } finally {
      close();
    }
  });
