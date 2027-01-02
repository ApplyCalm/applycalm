// A phone with a CV of the person's on the computer, against the real connection. The test plays
// the computer. Made-up data only (AGENTS.md, rule 8).
import type { CvChange, CvFileAnswer, PhoneCv, PhoneCvs } from "@applycalm/core/phone-link/cvs";
import { type CallName, FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { CvDesk } from "../../src/jobs/cv-desk.ts";
import type { CvShown, OpenCv } from "../../src/jobs/open-cv.ts";
import {
  connection,
  type Here,
  here,
  NAME,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callTo } from "../../../../packages/core/tests/phone-side/open-here.ts";

export const CV_CALLS = [
  ...FIRST_CALLS,
  "listCvs",
  "cvToEdit",
  "cvPicture",
  "saveCv",
  "chooseCvSent",
  "addCvOwnFile",
  "removeCv",
];
export const FILE = { name: "Rana.pdf", kind: "pdf", hasText: true, goes: true } as const;
export const MAPS: PhoneCv = {
  id: "4",
  name: "Maps",
  language: "en",
  title: "Cartographer",
  summary: "Draws maps.",
  entries: ["1"],
  skillOrder: [],
  template: "modern",
  mark: "a".repeat(64),
  choices: [
    { id: "1", name: "Cartographer", org: "Sample Geo", skills: ["QGIS", "SQL"] },
    { id: "2", name: "Courier", org: "Sample Post", skills: ["Driving"] },
  ],
  usedBy: { applications: [], total: 0, more: false },
};

/** A phone that is allowed by a computer which carries out `calls`, on its `count`th connection. */
export async function allowed(
  at: Here,
  calls: readonly string[] = CV_CALLS,
  count = 1,
): Promise<Guest> {
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest(count);
  await until(() => guest.heard.length > 0);
  await guest.end.allow({ ...at.computer.place, calls });
  await connection(at.link, "open");
  return guest;
}

/** The phone comes back after its connection ended, as its `count`th, to a computer that carries out `calls`. */
export async function comesBack(
  at: Here,
  count = 2,
  calls: readonly string[] = CV_CALLS,
): Promise<Guest> {
  at.link.back();
  at.link.front();
  const guest = await at.computer.guest(count);
  await guest.end.allow({ ...at.computer.place, calls });
  await connection(at.link, "open");
  return guest;
}

/** Answers the `count`th call of `name` that `guest` hears. */
export async function answers(
  guest: Guest,
  [name, count]: readonly [CallName, number],
  value: PhoneCv | PhoneCvs | CvChange | CvFileAnswer | null,
) {
  const call = await callTo(guest, name, count);
  await guest.end.send({ type: "answer", id: call.id, done: true, value });
  return call.input;
}

interface Opened {
  readonly at: Here;
  readonly guest: Guest;
  readonly cv: OpenCv;
  /** Every CV the phone has open. */
  readonly desk: CvDesk;
  readonly shown: (fits: (shown: CvShown) => boolean) => Promise<CvShown>;
}

/** Runs `body` with the CV read and before the person. */
export const openedCv = (body: (open: Opened) => Promise<void>): Promise<void> =>
  here(async (at) => {
    const guest = await allowed(at);
    const desk = new CvDesk(at.link);
    const cv = desk.cv("4");
    const close = cv.listen(() => undefined);
    const shown = (fits: (shown: CvShown) => boolean) =>
      until(() => (fits(cv.shown()) ? cv.shown() : undefined));
    try {
      await answers(guest, ["cvToEdit", 1], MAPS);
      await shown(({ old }) => !old);
      await body({ at, guest, cv, desk, shown });
    } finally {
      close();
    }
  });
