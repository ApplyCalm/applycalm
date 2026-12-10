// What forAgent reads of the saved questions ac_qa_lookup finds, and how long it reads them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { personOnly } from "../../src/tools/person-only.ts";
import { type FillRun, looked, saved, withRun } from "./fill-run.ts";
import { parted } from "./person-shapes.ts";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("person-only", body);

// Each lookup reads for up to 1 s, which a slower computer may stretch, so it has 30 s.
void test(
  "ac_qa_lookup reads only the saved questions its words find, and reads new ones for at most 1 s of the app's work, the rest on a later lookup",
  { timeout: 30_000 },
  () =>
    withFill(async ({ server, folder, other }) => {
      const parts = ["Project", "Scope", "Methods", "Tools", "Role", "Deliverables", "Skills"];
      const lines = (at: number) =>
        [...parts, "Results"].map((part) => `${part} ${at}`).join(" / ");
      const projects = Array.from({ length: 80 }, (_, at) =>
        [
          `Describe your work on project Nivora ${at}.`,
          ...Array.from({ length: 10 }, (_none, line) => lines(line + 1)),
        ].join("\n"),
      );
      for (const project of projects) await saved(folder, other, project, "Made a sample report.");
      const worked = async (question: string) => {
        const since = process.threadCpuUsage();
        const found = await looked(server, question);
        const { user, system } = process.threadCpuUsage(since);
        assert.ok((user + system) / 1000 < 1_500, `${question}: ${(user + system) / 1000} ms`);
        return found.length;
      };
      assert.equal(await worked("Notice period"), 0);
      const counts = [];
      while (counts.at(-1) !== projects.length && counts.length < projects.length)
        counts.push(await worked(""));
      assert.equal(counts.at(-1), projects.length);
    }),
);

void test("ac_qa_lookup reads the shortest saved questions first, so an answer saved after slower ones is found at once, and gives no answer whose question it has not read", () =>
  withFill(async ({ server, folder, other }) => {
    const slow = ["a", "b", "c"].map(parted);
    for (const question of slow) await saved(folder, other, question, "Kept the books.");
    // The longest, so read last, and an answer given before ac_ask_user refused its question.
    await saved(folder, other, `${parted("d")}\nPassport number`, "K0000000");
    await saved(folder, other, "Notice period", "4 weeks");
    const lookups = [];
    for (const _ of Array.from({ length: 6 })) {
      const since = process.threadCpuUsage();
      lookups.push(await looked(server, ""));
      const { user, system } = process.threadCpuUsage(since);
      assert.ok((user + system) / 1000 < 2_500, `${(user + system) / 1000} ms`);
    }
    assert.ok(lookups[0]?.some(([question]) => question === "Notice period"));
    assert.ok(lookups.every((found) => found.every(([, answer]) => answer !== "K0000000")));
    assert.deepEqual(
      lookups
        .at(-1)
        ?.map(([question]) => question)
        .toSorted(),
      ["Notice period", ...slow].toSorted(),
    );
  }));

void test("ac_qa_lookup leaves out each saved question too long to read and reads the next in the same lookup", () =>
  withFill(async ({ server, folder, other }) => {
    // Each is short as saved and over 2,000 characters once its ligatures are spelled out.
    const grown = Array.from({ length: 12 }, (_, at) => `Project ${at}: ${"ﷺ".repeat(112)}`);
    for (const question of grown) await saved(folder, other, question, "Made a sample report.");
    const start =
      "What is the earliest date you could start this role if we offered it to you after the interview and gave you time to finish your current notice period?";
    await saved(folder, other, start, "From 1 March");
    assert.deepEqual(await looked(server, ""), [[start, "From 1 March"]]);
  }));

/** `letter` and `at` inside 45 brackets, as a part of a question that reaches the units fast. */
const deep = (letter: string, at: number) => `${letter}${"(".repeat(45)}${at}${")".repeat(45)}`;

void test("ac_qa_lookup reads on past a saved question refused for its units within the 1 s", () =>
  withFill(async ({ server, folder, other }) => {
    // Its deep brackets reach the units in a small part of the 1 s, so a slower computer reads
    // on past it too; given 60 s, it is refused for its units alone.
    const marks = String.fromCharCode(0xad, 0x301);
    const units = [0, 1]
      .map(
        (at) =>
          `${"a b c d e f g h"
            .split(" ")
            .map((letter) => deep(letter, at))
            .join(":")}${marks}`,
      )
      .join("\n");
    assert.equal(personOnly({ question: units }, 60_000), "long");
    const notices = Array.from(
      { length: 40 },
      (_, at) => `tell us about the notice you must give ${at}`,
    );
    const start = `When could you start? ${notices.join(", ")}.`;
    assert.ok(start.length > units.length);
    // No other test reads "Relocation", so it is read first and the units question after it.
    await saved(folder, other, "Relocation", "Yes, within the UK");
    await saved(folder, other, units, "Made a sample report.");
    await saved(folder, other, start, "From 1 March");
    const found = await looked(server, "");
    assert.equal(found.length, 2);
    assert.deepEqual(new Set(found.map(([question]) => question)), new Set(["Relocation", start]));
  }));
