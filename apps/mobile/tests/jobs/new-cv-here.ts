// A phone that makes a new CV from a file, against the real connection. The test plays the computer.
// Made-up data only (AGENTS.md, rule 8).
import { createHash } from "node:crypto";
import type { ImportReview } from "@applycalm/core/import-review";
import type { ImportNow, PhoneCvImport } from "@applycalm/core/phone-link/cv-import";
import type { CallName, NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import { FileWay } from "../../src/jobs/cv-file.ts";
import { NewCv, type NewCvShown } from "../../src/jobs/new-cv.ts";
import { type Here, here, needs } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callTo } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { allowed, comesBack as returns, CV_CALLS } from "./cv-here.ts";

export const IMPORT_CALLS = [
  ...CV_CALLS,
  "addNewCvFile",
  "getCvImport",
  "readCvImport",
  "stopCvImport",
  "dropCvImport",
  "saveCvImport",
];
export const FILE = { name: "Rana.pdf", digest: "d".repeat(64) };
export const BYTES = Uint8Array.from({ length: 9 }, (_, at) => at);
const digest = createHash("sha256").update(BYTES).digest("hex");
export const MINE = { ...FILE, digest };
export const picked = { name: FILE.name, reading: Promise.resolve(BYTES) };
export const AGENT = { provider: "codex", model: null, recipient: "e".repeat(64) } as const;
export const REVIEW: ImportReview = {
  cvs: [{ file: FILE.name, language: "en", name: "Support", title: "Engineer", summary: "Helps." }],
  contact: [{ field: "email", choices: ["rana@example.com", ""] }],
  groups: [
    {
      org: "Orchard Lane",
      role: "",
      from: null,
      to: null,
      known: false,
      entries: [
        { id: "help", type: "project", title: "Help pages", text: "Wrote.", skills: [], files: [] },
      ],
    },
  ],
  newSkills: [],
  nameMissing: false,
  whole: { links: [], held: [] },
};
export const comesBack = (at: Parameters<typeof returns>[0]) => returns(at, 2, IMPORT_CALLS);
export const savedBy = (
  isHere: boolean,
  now: PhoneCvImport["now"] = { kind: "none" },
): PhoneCvImport => ({
  now,
  saved: { import: "a.2", cv: "7", here: isHere },
});
export const NONE: PhoneCvImport = { now: { kind: "none" }, saved: null };
type Kind<K extends ImportNow["kind"]> = Extract<ImportNow, { readonly kind: K }>;
export const ready = (key = "a.1"): Kind<"file"> => ({
  kind: "file",
  import: key,
  file: FILE,
  agent: AGENT,
});
export const reading = (key = "a.2"): Kind<"reading"> => ({
  kind: "reading",
  import: key,
  file: FILE,
  since: "2027-01-02T12:00:00.000Z",
});
export const review = (key = "a.2", more: Partial<Kind<"review">> = {}): Kind<"review"> => ({
  kind: "review",
  import: key,
  file: FILE,
  review: REVIEW,
  values: {},
  mark: "b".repeat(64),
  ...more,
});

/** Answers the `count`th call of `name` that `guest` hears, and tells what was in it. */
export async function answers(
  guest: Guest,
  [name, count]: readonly [CallName, number],
  value: Schema.Json,
) {
  const call = await callTo(guest, name, count);
  await guest.end.send({ type: "answer", id: call.id, done: true, value });
  return call.input;
}

interface Opened {
  readonly at: Here;
  readonly guest: Guest;
  readonly cv: NewCv;
  /** The person goes to another screen. */
  readonly leaves: () => void;
  readonly shown: (fits: (shown: NewCvShown) => boolean) => Promise<NewCvShown>;
  /** The computer says that the import changed, and answers the phone's `count`th look with `next`. */
  readonly moves: (count: number, next: ImportNow | PhoneCvImport, guest?: Guest) => Promise<void>;
}

const whole = (next: ImportNow | PhoneCvImport): PhoneCvImport =>
  "now" in next ? next : { now: next, saved: null };

/** Runs `body` with the import `first` on the screen. */
export const openedNewCv = (
  first: ImportNow | PhoneCvImport,
  body: (open: Opened) => Promise<void>,
): Promise<void> =>
  here(async (at) => {
    const guest = await allowed(at, IMPORT_CALLS);
    const cv = new NewCv(at.link, new FileWay());
    const close = cv.listen(() => undefined);
    const shown = (fits: (shown: NewCvShown) => boolean) =>
      until(() => (fits(cv.shown()) ? cv.shown() : undefined));
    let told = 0;
    const moves: Opened["moves"] = async (count, next, by = guest) => {
      told += 1;
      const cvImport: NeedsYou["cvImport"] = { at: told, kind: "file", file: FILE.name };
      await by.end.send({ ...needs(), cvImport });
      await answers(by, ["getCvImport", count], { ...whole(next) });
    };
    try {
      await answers(guest, ["getCvImport", 1], { ...whole(first) });
      await shown(({ old }) => !old);
      await body({ at, guest, cv, leaves: close, shown, moves });
    } finally {
      close();
    }
  });
