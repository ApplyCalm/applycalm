// What the lock screen says of the applications: what waits for the person first, then the work.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { LinkView } from "../../src/link/phone-link.ts";
import { isolated } from "../../src/isolated.ts";
import { contentOf } from "../../src/lock-screen/content.ts";
import { wordsIn } from "../../src/words.ts";
import { ROW } from "../link/phone-here.ts";

type Said = Pick<NeedsYou, "line" | "atWork"> & { readonly waiting?: NeedsYou["waiting"] };

const named = (application: string, company: string | null = `Company ${application}`) => ({
  application,
  company,
  role: `Role ${application}`,
});
const waits = (application: string) => ({ ...ROW, ...named(application) });
const works = (application: string) => ({ ...named(application), working: true }) as const;
const paired = (said: Said): LinkView => ({
  state: "paired",
  connection: "open",
  host: "192.168.1.20",
  waiting: [],
  old: false,
  ...said,
});
const content = (said: Said, language: "en" | "ar" = "en") =>
  contentOf(paired(said), { language, t: wordsIn(language).t, says: ({ kind }) => `says ${kind}` });

void test("nothing at work and nothing that waits leaves the lock screen alone", () => {
  equal(content({}), undefined);
  equal(content({ atWork: [named("4")] }), undefined);
  const words = { language: "en", t: wordsIn("en").t, says: () => "" } as const;
  equal(contentOf({ state: "alone", removed: false }, words), undefined);
  equal(contentOf({ ...paired({}), state: "starting" }, words), undefined);
});

void test("one that waits is named, with the job and what it needs, before what is at work", () => {
  const shown = content({ waiting: [waits("7")], atWork: [works("8"), named("9")] });
  deepEqual(
    [shown?.heading, shown?.count, shown?.needs, shown?.more],
    [`Needs you: ${isolated("Company 7")}`, "1", true, undefined],
  );
  const address = "applycalm://application/7";
  deepEqual(shown?.rows, [
    { address, name: "Role 7", says: `says ${ROW.kind}`, needs: true },
    { address: "applycalm://application/8", name: "Company 8", says: "Working now", needs: false },
  ]);
});

void test("one at work is named, with the job", () => {
  const shown = content({ atWork: [works("8")] });
  equal(shown?.heading, `Working on ${isolated("Company 8")}`);
  const address = "applycalm://application/8";
  deepEqual(shown?.rows, [{ address, name: "Role 8", needs: false }]);
});

void test("one with no more than a name says each thing once", () => {
  const bare = { company: null, role: "Baker" };
  const waiting = content({ waiting: [{ ...waits("7"), ...bare }] });
  equal(waiting?.heading, `Needs you: ${isolated("Baker")}`);
  deepEqual(
    waiting?.rows.map(({ name, says }) => [name, says]),
    [[`says ${ROW.kind}`, undefined]],
  );
  const working = content({ atWork: [{ ...works("8"), ...bare }] });
  deepEqual([working?.heading, working?.rows], [`Working on ${isolated("Baker")}`, []]);
});

void test("several at work are each named with the job, whether the line has them or not", () => {
  const line = { running: named("1"), alsoRunning: [named("2")], entries: [] };
  const shown = content({ line, atWork: [works("2")] });
  equal(shown?.heading, "Working on 2 applications");
  deepEqual([shown?.count, shown?.needs], ["2", false]);
  deepEqual(
    shown?.rows.map(({ name, says }) => [name, says]),
    [
      ["Company 1", "Role 1"],
      ["Company 2", "Role 2"],
    ],
  );
});

void test("a tap opens the one the heading counts, and the list where it counts more", () => {
  const one = "applycalm://application/7";
  equal(content({ waiting: [waits("7")], atWork: [works("8"), works("9")] })?.opens, one);
  equal(content({ atWork: [works("7")] })?.opens, one);
  equal(content({ waiting: [waits("7"), waits("8")] })?.opens, "applycalm://needs");
  equal(content({ atWork: [works("7"), works("8")] })?.opens, "applycalm://needs");
});

void test("one that waits for the person is not said to be at work too", () => {
  const shown = content({ waiting: [waits("7")], atWork: [works("7")] });
  deepEqual(
    shown?.rows.map(({ needs }) => needs),
    [true],
  );
});

void test("three are named and the rest are counted", () => {
  const shown = content({ waiting: ["1", "2", "3", "4", "5"].map(waits) });
  equal(shown?.rows.length, 3);
  equal(shown?.more, "2 more");
  equal(shown?.heading, "5 applications need you");
});

void test("while something waits, only what waits is counted, as in the heading", () => {
  const shown = content({ waiting: ["1", "2", "3", "4"].map(waits), atWork: [works("5")] });
  deepEqual([shown?.count, shown?.more, shown?.opened.more], ["4", "1 more", "2 more"]);
  const one = content({ waiting: [waits("1")], atWork: ["2", "3", "4"].map(works) });
  deepEqual([one?.rows.length, one?.more, one?.opened], [3, undefined, { rows: 2 }]);
});

void test("the place beside the camera has the height for two and counts the rest itself", () => {
  const [two, three, five] = [2, 3, 5].map((many) =>
    content({ waiting: Array.from({ length: many }, (_, at) => waits(String(at + 1))) }),
  );
  deepEqual(two?.opened, { rows: 2 });
  deepEqual(three?.opened, { rows: 2, more: "1 more" });
  deepEqual(five?.opened, { rows: 2, more: "3 more" });
});

void test("a job nobody read yet has the name the lists give it, and a long one leaves room beside it", () => {
  const long = "A".repeat(200);
  const shown = content({ waiting: [waits("1"), { ...waits("2"), ...named("2", long) }] });
  const unread = { company: null, role: null };
  const names = content({ waiting: [{ ...waits("1"), ...unread }, waits("2")] })?.rows;
  equal(names?.[0]?.name, "New application");
  equal(shown?.rows[1]?.name, `${"A".repeat(23)}…`);
});

void test("Arabic has its own words and says that it reads from the right", () => {
  const shown = content({ waiting: [waits("1"), waits("2")] }, "ar");
  equal(shown?.heading, "طلبان بانتظارك");
  equal(shown?.fromRight, true);
  equal(content({ waiting: [waits("1")] })?.fromRight, false);
});
