import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { FIELD, startingFields } from "../src/import-fields.ts";
import { entryFields, linesUnder, readSave } from "../src/import-read.ts";
import { type ImportReview, ImportSaveSchema } from "../src/import-review.ts";

// Made-up data only (AGENTS.md, rule 8).
const REVIEW: ImportReview = {
  cvs: [
    { file: "rana-support.pdf", language: "en", name: "Support", title: "Support engineer" },
    { file: "rana-support.docx", language: "en", name: "Support 2", title: "" },
  ],
  contact: [{ field: "phone", choices: ["+44 7700 900481", "+44 7700 900127"] }],
  groups: [
    {
      org: "Orchard Lane",
      role: "Support engineer",
      from: "2021",
      to: null,
      known: false,
      entries: [
        { id: "orchard", type: "role", title: "Support engineer", text: "", skills: [], files: [] },
        { id: "help", type: "project", title: "Help pages", text: "", skills: [], files: [] },
      ],
    },
  ],
  newSkills: [],
  nameMissing: false,
};

/** A review form's fields as the person left them. */
const formWith =
  (fields: Readonly<Record<string, string>>) =>
  (name: string): string =>
    fields[name] ?? "";

void test("Save sends the names, the chosen facts and the ticked entries, trimmed", () => {
  const read = readSave(
    REVIEW,
    formWith({
      [FIELD.cvName(0)]: " Support ",
      [FIELD.cvTitle(0)]: "Support engineer",
      [FIELD.cvName(1)]: "Support, longer",
      [FIELD.contact("phone")]: "+44 7700 900127",
      [FIELD.keep("help")]: "on",
      // The review starts each entry's name as the agent found it.
      [FIELD.entryName("help")]: "Help pages",
    }),
  );
  assert.deepEqual(read, {
    input: {
      cvs: [
        { file: "rana-support.pdf", name: "Support", title: "Support engineer" },
        { file: "rana-support.docx", name: "Support, longer", title: "" },
      ],
      contact: { phone: "+44 7700 900127" },
      keep: ["help"],
    },
  });
});

void test("a CV with no name is not sent, and its field says so", () => {
  const read = readSave(REVIEW, formWith({ [FIELD.cvName(0)]: "Support", [FIELD.cvName(1)]: " " }));
  assert.deepEqual(read, { problems: { [FIELD.cvName(1)]: "required" } });
});

void test("the review starts as the agent found it, with the first of each fact and every entry ticked", () => {
  const start = startingFields(REVIEW);
  assert.deepEqual(
    readSave(REVIEW, (name) => start[name] ?? ""),
    {
      input: {
        cvs: [
          { file: "rana-support.pdf", name: "Support", title: "Support engineer" },
          { file: "rana-support.docx", name: "Support 2", title: "" },
        ],
        contact: { phone: "+44 7700 900481" },
        keep: ["orchard", "help"],
      },
    },
  );
});

void test("with no name in any file or the profile, Save sends the name written, and waits for one", () => {
  const unnamed = { ...REVIEW, contact: [], nameMissing: true };
  const names = { [FIELD.cvName(0)]: "Support", [FIELD.cvName(1)]: "Support 2" };
  assert.deepEqual(readSave(unnamed, formWith({ ...names, [FIELD.fullName]: " " })), {
    problems: { [FIELD.fullName]: "required" },
  });
  const read = readSave(unnamed, formWith({ ...names, [FIELD.fullName]: " Rana Example " }));
  assert.deepEqual("input" in read ? read.input.contact : undefined, { fullName: "Rana Example" });
});

/** The review's fields as they start, with `edits` written over them. */
const startedWith =
  (review: ImportReview, edits: Readonly<Record<string, string>>) =>
  (name: string): string =>
    ({ ...startingFields(review), ...edits })[name] ?? "";

void test("Save sends each kept entry the person edited, in their words, and no other", () => {
  const read = readSave(
    REVIEW,
    startedWith(REVIEW, {
      [FIELD.entryName("help")]: " Help centre pages ",
      [FIELD.entryText("help")]: "Wrote the help pages.\n\n  Cut the refund tickets. ",
      [FIELD.entrySkills("help")]: "Writing، SQL",
    }),
  );
  assert.deepEqual("input" in read ? read.input.edits : undefined, [
    {
      id: "help",
      title: "Help centre pages",
      bullets: ["Wrote the help pages.", "Cut the refund tickets."],
      skills: ["Writing", "SQL"],
    },
  ]);
});

void test("an edit of an unticked entry is not sent, and an entry left with no name is flagged", () => {
  const unticked = readSave(
    REVIEW,
    startedWith(REVIEW, { [FIELD.keep("help")]: "", [FIELD.entryName("help")]: "Help centre" }),
  );
  assert.ok("input" in unticked);
  assert.ok(!("edits" in unticked.input));
  const unnamed = readSave(REVIEW, startedWith(REVIEW, { [FIELD.entryName("help")]: " " }));
  assert.deepEqual(unnamed, { problems: { [FIELD.entryName("help")]: "required" } });
});

const long = (length: number) => "a".repeat(length);

void test("each text longer than Save takes is flagged with its limit, and what fits is sent", () => {
  const problemsOf = (edits: Readonly<Record<string, string>>) => {
    const read = readSave({ ...REVIEW, nameMissing: true }, startedWith(REVIEW, edits));
    return "problems" in read ? read.problems : {};
  };
  const [name, text, skills] = [
    FIELD.entryName("help"),
    FIELD.entryText("help"),
    FIELD.entrySkills("help"),
  ];
  assert.deepEqual(
    problemsOf({
      [FIELD.cvName(0)]: long(101),
      [FIELD.cvTitle(1)]: long(201),
      [FIELD.fullName]: long(201),
      [name]: long(201),
      [text]: `Wrote the help pages.\n${long(1001)}`,
      [skills]: `SQL, ${long(101)}`,
    }),
    {
      [FIELD.cvName(0)]: { over: "text", max: 100 },
      [FIELD.cvTitle(1)]: { over: "text", max: 200 },
      [FIELD.fullName]: { over: "text", max: 200 },
      [name]: { over: "text", max: 200 },
      [text]: { over: "line", max: 1000 },
      [skills]: { over: "skill", max: 100 },
    },
  );
  const [lines, many] = ["a\n".repeat(31), "SQL,".repeat(51)];
  assert.deepEqual(
    problemsOf({ [FIELD.fullName]: "Rana Example", [text]: lines, [skills]: many }),
    { [text]: { over: "lines", max: 30 }, [skills]: { over: "skills", max: 50 } },
  );
  const fits = {
    [FIELD.cvName(0)]: long(100),
    [FIELD.cvTitle(0)]: long(200),
    [FIELD.fullName]: long(200),
    [name]: long(200),
    [text]: `${long(1000)}\n`.repeat(30),
    [skills]: `${long(100)},`.repeat(50),
  };
  assert.deepEqual(problemsOf(fits), {});
  const read = readSave({ ...REVIEW, nameMissing: true }, startedWith(REVIEW, fits));
  assert.ok("input" in read && Schema.is(ImportSaveSchema)(read.input));
  // An entry left out is not saved, so nothing in it holds Save up.
  const unticked = { [FIELD.fullName]: "Rana Example", [FIELD.keep("help")]: "", [text]: lines };
  assert.deepEqual(problemsOf(unticked), {});
});

void test("each problem that Save finds in an entry is in a field of its row, which opens for it", () => {
  const edits = [
    { [FIELD.entryName("help")]: " " },
    { [FIELD.entryText("help")]: long(1001) },
    { [FIELD.entrySkills("help")]: long(101) },
  ];
  for (const edit of edits) {
    const read = readSave(REVIEW, startedWith(REVIEW, edit));
    assert.ok("problems" in read);
    const [field = "", ...others] = Object.keys(read.problems);
    assert.deepEqual(others, []);
    assert.ok(entryFields("help").includes(field), field);
  }
});

void test("an entry the person did not touch never holds Save up, whatever its skills hold", () => {
  const [group] = REVIEW.groups;
  assert.ok(group);
  const skills = Array.from({ length: 30 }, (_, nth) => `Maps ${nth}, charts, plans`);
  const entry = { id: "help", type: "project", title: "Help pages", files: [] } as const;
  const review = { ...REVIEW, groups: [{ ...group, entries: [{ ...entry, text: "", skills }] }] };
  const read = readSave(review, startedWith(review, {}));
  assert.ok("input" in read);
  assert.deepEqual([read.input.keep, read.input.edits], [["help"], undefined]);
  // Once a part of it is changed, all of it is sent, with its skills as they were found.
  const changed = readSave(review, startedWith(review, { [FIELD.entryText("help")]: "Wrote." }));
  assert.ok("input" in changed);
  assert.deepEqual(changed.input.edits?.[0]?.skills, skills);
  // Skills the person writes are parted at each comma, and there are too many of those.
  const typed = `${skills.join(", ")}, maps`;
  const written = readSave(review, startedWith(review, { [FIELD.entrySkills("help")]: typed }));
  assert.ok("problems" in written && written.problems[FIELD.entrySkills("help")]);
});

void test("a skill with a comma stays one when another part of its entry is edited", () => {
  const [group] = REVIEW.groups;
  assert.ok(group);
  const skills = ["Maps,\ncharts", "SQL"];
  const entry = { id: "help", type: "project", title: "Help pages", files: [] } as const;
  const review = { ...REVIEW, groups: [{ ...group, entries: [{ ...entry, text: "", skills }] }] };
  const sent = (edits: Readonly<Record<string, string>>) => {
    const read = readSave(review, startedWith(review, edits));
    return "input" in read ? read.input.edits?.[0]?.skills : read.problems;
  };
  assert.deepEqual(sent({ [FIELD.entryName("help")]: "Help centre" }), skills);
  assert.deepEqual(sent({ [FIELD.entrySkills("help")]: "Maps, charts" }), ["Maps", "charts"]);
});

void test("an entry shows each of its lines but the name it begins with, and a job shows them all", () => {
  const pages = {
    id: "help",
    type: "project",
    title: "Help pages",
    text: "",
    skills: [],
    files: [],
  } as const;
  const under = (type: "achievement" | "project" | "role", text: string, name = "Help pages") =>
    linesUnder(
      { ...pages, type },
      formWith({ [FIELD.entryName("help")]: name, [FIELD.entryText("help")]: text }),
    );
  assert.deepEqual(under("achievement", "Help pages\nWrote them.\nHelp pages"), [
    "Wrote them.",
    "Help pages",
  ]);
  assert.deepEqual(under("project", "Help pages\nWrote them."), ["Help pages", "Wrote them."]);
  assert.deepEqual(under("role", "Help pages\nWrote them."), ["Help pages", "Wrote them."]);
});

void test("the review of a phone's file says what stays of its summary and links, and another does not", () => {
  const [cv] = REVIEW.cvs;
  assert.ok(cv);
  const links = ["https://rana.example", "https://maps.example/rana?of=2"];
  const whole = {
    ...REVIEW,
    cvs: [{ ...cv, summary: "Helps people who are stuck." }],
    whole: { links, held: [] },
  };
  const sent = (review: ImportReview, edits: Readonly<Record<string, string>> = {}) => {
    const read = readSave(review, startedWith(review, edits));
    assert.ok("input" in read);
    return [read.input.links, read.input.cvs.map(({ noSummary }) => noSummary)];
  };
  assert.deepEqual(sent(whole), [links, [undefined]]);
  const left = { [FIELD.cvSummary(0)]: "", [FIELD.link(links[1] ?? "")]: "" };
  assert.deepEqual(sent(whole, left), [[links[0]], [true]]);
  assert.deepEqual(sent(REVIEW, left), [undefined, [undefined, undefined]]);
  // A job of it that is left out is not saved, so nobody has to say when it ended.
  const job = { id: "orchard", type: "role", title: "Engineer", text: "", skills: [], files: [] };
  const early = { ...job, type: "role" as const, from: "2021", askedEnd: "2019" };
  const group = { org: "Orchard Lane", role: "Engineer", from: "2021", to: "2019", known: false };
  const asked = { ...whole, groups: [{ ...group, entries: [early] }] };
  assert.ok("input" in readSave(asked, startedWith(asked, { [FIELD.keep("orchard")]: "" })));
  const own = { ...REVIEW, groups: asked.groups };
  assert.ok("problems" in readSave(own, startedWith(own, { [FIELD.keep("orchard")]: "" })));
});
