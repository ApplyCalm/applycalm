import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { CV_FILE_BYTES_MAX, type CvFileRow, HEAD_BYTES } from "../../../src/shared/import.ts";
import { FIELD, startingFields } from "../../../src/shared/import-fields.ts";
import {
  type FindAnswer,
  type ImportReview,
  ImportSaveSchema,
} from "../../../src/shared/import-review.ts";
import type { ImportState } from "../../../src/shared/import-state.ts";
import {
  agentsEnd,
  droppedFile,
  filesOf,
  linesUnder,
  readSave,
  viewOf,
} from "../../../src/renderer/cv-import/live.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROWS: readonly CvFileRow[] = [
  { id: "1", name: "rana-support.pdf", kind: "pdf", size: 188_416, state: "read" },
  { id: "2", name: "rana-support.docx", kind: "docx", size: 1, state: "read" },
  { id: "3", name: "notes.pages", size: 2048, state: "notCv" },
  { id: "4", name: "rana-support.pdf", size: null, state: "added" },
];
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

void test("each file shows its kind, its size in kilobytes and its state", () => {
  assert.deepEqual(filesOf(ROWS, false), [
    { id: "1", name: "rana-support.pdf", kind: "PDF", kilobytes: 184, state: "read" },
    { id: "2", name: "rana-support.docx", kind: "DOCX", kilobytes: 1, state: "read" },
    { id: "3", name: "notes.pages", kilobytes: 2, state: "notCv" },
    { id: "4", name: "rana-support.pdf", state: "added" },
  ]);
});

void test("while the agent runs, each file read is being sorted, and the others keep their state", () => {
  assert.deepEqual(
    filesOf(ROWS, true).map((file) => file.state),
    ["sorting", "sorting", "notCv", "added"],
  );
});

/** The import on the first of ROWS, at `phase`. */
const REST = { id: 1, opening: false, stopping: false, late: [], saved: null } as const;
const at = (phase: ImportState["phase"], opening = false) =>
  viewOf({ ...REST, files: ROWS.slice(0, 1), phase, opening });
const FILES = filesOf(ROWS.slice(0, 1), false);

void test("an import with no file chooses, and one with files waits, reads or failed", () => {
  const none = { ...REST, files: [], phase: { kind: "files" } } as const;
  assert.deepEqual(viewOf(none), { step: "choose" });
  assert.deepEqual(viewOf({ ...none, opening: true }), { step: "choose", opening: true });
  assert.deepEqual(at({ kind: "files" }), { step: "ready", files: FILES });
  assert.deepEqual(at({ kind: "files" }, true), { step: "ready", files: FILES, opening: true });
  assert.deepEqual(at({ kind: "failed" }), { step: "failed", files: FILES });
  const sorting = filesOf(ROWS.slice(0, 1), true);
  const since = "2026-12-03T14:00:00.000Z";
  assert.deepEqual(at({ kind: "reading", since }), {
    step: "reading",
    files: sorting,
    since: new Date(since),
  });
});

void test("a review comes back with what the person changed, and says that a Save failed", () => {
  const review = {
    kind: "review",
    id: 4,
    review: REVIEW,
    values: { "cv-0-name": "Help" },
    saveFailed: false,
    saving: false,
  } as const;
  const shown = {
    step: "review",
    id: 4,
    review: REVIEW,
    values: { "cv-0-name": "Help" },
    leftOut: [],
  };
  assert.deepEqual(at(review), shown);
  assert.deepEqual(at({ ...review, saveFailed: true }), { ...shown, saveFailed: true });
  assert.deepEqual(at({ ...review, saving: true }), { ...shown, saving: true });
  // Each file with no CV shows before Save, by name and once.
  const all = viewOf({ ...REST, files: ROWS, phase: review });
  assert.deepEqual(all.step === "review" && all.leftOut, ["notes.pages"]);
});

void test("each answer of a run becomes the page's step, with the files beside it", () => {
  const ran = { cli: "claude" } as const;
  const answered = (result: FindAnswer) => at({ kind: "answered", result, ran });
  assert.deepEqual(answered({ kind: "nothing" }), { step: "nothing", files: FILES });
  const provider = "https://llm.example.com/v1";
  assert.deepEqual(answered({ kind: "provider", provider }), {
    step: "provider",
    files: FILES,
    provider,
  });
  assert.deepEqual(answered({ kind: "provider", provider, eachTime: true }), {
    step: "provider",
    files: FILES,
    provider,
    eachTime: true,
  });
  const refused = { step: "refused", files: FILES, ran };
  assert.deepEqual(answered({ kind: "refused", reason: "signedOut" }), {
    ...refused,
    reason: "signedOut",
  });
  const resetsAt = "2026-12-03T14:00:00.000Z";
  assert.deepEqual(answered({ kind: "refused", reason: "usageLimit", resetsAt }), {
    ...refused,
    reason: "usageLimit",
    resetsAt: new Date(resetsAt),
  });
  assert.deepEqual(answered({ kind: "refused", reason: "cliFailed", step: "startup" }), {
    ...refused,
    reason: "cliFailed",
    stoppedAt: "startup",
  });
});

void test("files held back as the AI changed stand beside that, ready to be read again", () => {
  const now = { account: null, model: null, effort: null, serviceTier: null };
  const result = { kind: "agentChanged", now } as const;
  assert.deepEqual(at({ kind: "answered", result, ran: {} }), {
    step: "agentChanged",
    files: FILES,
  });
});

void test("a refusal over the provider comes as its question, so one as a refusal is an error", () => {
  const result = { kind: "refused", reason: "provider" } as const;
  assert.throws(() => at({ kind: "answered", result, ran: {} }));
});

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

void test("a dropped file goes whole, and one past the limit by its size and first bytes", async () => {
  const small = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], "cv.pdf");
  const dropped = await droppedFile(small);
  assert.ok("bytes" in dropped);
  assert.deepEqual([...dropped.bytes], [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
  const big = new File([new Uint8Array(CV_FILE_BYTES_MAX + 1).fill(0x25)], "scan.pdf");
  const head = await droppedFile(big);
  assert.deepEqual(head, {
    name: "scan.pdf",
    size: CV_FILE_BYTES_MAX + 1,
    head: new Uint8Array(HEAD_BYTES).fill(0x25),
  });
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
  assert.equal("input" in unticked && "edits" in unticked.input, false);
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

void test("an end nobody wrote is the agent's, now, or a year read as the job form reads one", () => {
  const job = {
    id: "orchard",
    type: "role",
    title: "Support engineer",
    text: "",
    skills: [],
    files: [],
    from: "2021-03",
    to: "2024",
    askedEnd: "2024",
  } as const;
  const group = { org: "Orchard Lane", role: job.title, from: job.from, to: job.to, known: false };
  const review: ImportReview = {
    cvs: [],
    contact: [],
    groups: [{ ...group, entries: [job] }],
    newSkills: [],
    nameMissing: false,
  };
  const [end, year] = [FIELD.entryEnd("orchard"), FIELD.entryEndYear("orchard")];
  const saved = (changed: Record<string, string>) => {
    const read = readSave(review, startedWith(review, changed));
    return "input" in read ? read.input.ends : read.problems;
  };
  assert.deepEqual(saved({}), { [end]: "required" });
  assert.deepEqual(saved({ [end]: "ended" }), [{ id: "orchard", end: "ended" }]);
  assert.deepEqual(saved({ [end]: "now" }), [{ id: "orchard", end: "now" }]);
  assert.deepEqual(saved({ [end]: "other", [year]: " ٢٠٢٣ " }), [{ id: "orchard", end: "2023" }]);
  assert.deepEqual(saved({ [end]: "other" }), { [year]: "year" });
  assert.deepEqual(saved({ [end]: "other", [year]: "23" }), { [year]: "year" });
  assert.deepEqual(saved({ [end]: "other", [year]: "2019" }), { [year]: "toBeforeFrom" });

  // The agent's own end is held to the same rule as one the person writes, so an early one is no choice.
  const offered = (askedEnd: string) => agentsEnd({ ...job, askedEnd });
  assert.deepEqual(["2020", "2021-02", "2021", "2021-03"].map(offered), [
    undefined,
    undefined,
    "2021",
    "2021-03",
  ]);
  // A review saved before that rule may hold the choice, which nothing on the screen shows any more.
  const early: ImportReview = {
    ...review,
    groups: [{ ...group, entries: [{ ...job, askedEnd: "2020" }] }],
  };
  assert.deepEqual(readSave(early, startedWith(early, { [end]: "ended" })), {
    problems: { [end]: "required" },
  });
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
