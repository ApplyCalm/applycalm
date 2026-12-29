import assert from "node:assert/strict";
import { test } from "node:test";
import {
  linesOf,
  readCertification,
  readContact,
  readEntry,
  readJob,
  readStudy,
  readWork,
} from "../src/profile-forms.ts";

/** A form's fields as the page reads them: a missing field reads as empty. */
const fields =
  (values: Record<string, string>) =>
  (name: string): string =>
    values[name] ?? "";

// Made-up data only (AGENTS.md, rule 8).
void test("the contact form trims each fact and keeps one line for each line written", () => {
  const read = readContact(
    fields({
      name: "  Rana Example ",
      email: "rana@example.com",
      links: "example.com/rana\n\n  github.com/rana-example  \n",
      languages: "Arabic, native\r\nEnglish, fluent",
    }),
  );
  assert.deepEqual(read, {
    input: {
      name: "Rana Example",
      headline: "",
      email: "rana@example.com",
      phone: "",
      place: "",
      notice: "",
      links: ["example.com/rana", "github.com/rana-example"],
      rightToWork: [],
      languages: ["Arabic, native", "English, fluent"],
    },
  });
});

void test("the contact form asks for the name and sends nothing without it", () => {
  assert.deepEqual(readContact(fields({ name: "   " })), { problems: { name: "required" } });
});

void test("each form names the field that is longer than it can send", () => {
  const [long, most] = ["a".repeat(201), "a".repeat(200)];
  const contact = readContact(
    fields({ name: "Rana Example", place: long, phone: most, links: `${most}\n${long}` }),
  );
  assert.deepEqual(contact, { problems: { place: "line", links: "lines" } });
  const skills = Array.from({ length: 51 }, (_none, at) => `Skill ${at}`).join(", ");
  const place = { jobId: "3", entryId: null };
  assert.deepEqual(readEntry(fields({ name: long, skills }), place), {
    problems: { name: "line", skills: "lines" },
  });
  assert.deepEqual(readWork(fields({ skills }), { id: "3" }), { problems: { skills: "lines" } });
  const job = readJob(fields({ company: long, role: long, from: "2021", to: "2023" }), null);
  assert.deepEqual(job, { problems: { company: "line", role: "line" } });
  assert.deepEqual(readStudy(fields({ what: long, where: "Northgate" }), null), {
    problems: { what: "line" },
  });
  assert.deepEqual(readCertification(fields({ name: "First aid", issuer: long }), null), {
    problems: { issuer: "line" },
  });
});

void test("a job takes its years in Arabic digits as well as Latin ones", () => {
  const read = readJob(
    fields({ company: "Orchard Lane", role: "Support", from: "٢٠٢١", to: "2023" }),
    null,
  );
  assert.deepEqual(read, {
    input: { jobId: null, company: "Orchard Lane", role: "Support", from: "2021", to: "2023" },
  });
});

void test("a job held now has no end, whatever the To field holds", () => {
  const read = readJob(
    fields({ company: "Orchard Lane", role: "Support", from: "2021", to: "20", current: "on" }),
    "4",
  );
  assert.deepEqual(read, {
    input: { jobId: "4", company: "Orchard Lane", role: "Support", from: "2021", to: null },
  });
});

void test("a job already saved may leave its start year empty, and a new one may not", () => {
  const blank = fields({ company: "Orchard Lane", role: "Support", current: "on" });
  assert.deepEqual(readJob(blank, "4"), {
    input: { jobId: "4", company: "Orchard Lane", role: "Support", from: null, to: null },
  });
  assert.deepEqual(readJob(blank, null), { problems: { from: "year" } });
  assert.deepEqual(readJob(fields({ company: "A", role: "B", from: "21" }), "4"), {
    problems: { from: "year", to: "toMissing" },
  });
});

void test("a job names every problem at once", () => {
  assert.deepEqual(readJob(fields({ from: "21" }), null), {
    problems: { company: "required", role: "required", from: "year", to: "toMissing" },
  });
  const backwards = readJob(fields({ company: "A", role: "B", from: "2023", to: "2021" }), null);
  assert.deepEqual(backwards, { problems: { to: "toBeforeFrom" } });
});

void test("an entry splits its skills on commas, the Arabic comma too", () => {
  const read = readEntry(
    fields({
      name: "Help pages",
      text: " Wrote the help pages. ",
      skills: "Writing، SQL, ,",
      use: "on",
    }),
    { jobId: "3", entryId: null },
  );
  assert.deepEqual(read, {
    input: {
      jobId: "3",
      entryId: null,
      name: "Help pages",
      text: "Wrote the help pages.",
      skills: ["Writing", "SQL"],
      useInCvs: true,
    },
  });
});

void test("an entry with no name is refused, and an unticked box keeps it out of CVs", () => {
  assert.deepEqual(readEntry(fields({}), { jobId: "3", entryId: "9" }), {
    problems: { name: "required" },
  });
  const read = readEntry(fields({ name: "Help pages" }), { jobId: "3", entryId: "9" });
  assert.ok("input" in read, "a valid entry was refused");
  assert.equal(read.input.useInCvs, false);
});

void test("an entry's text may run to what an import keeps on an entry, and no further", () => {
  const place = { jobId: "3", entryId: null };
  // An import keeps up to 30 lines of 1,000 characters on an entry, each on a line of its own.
  const most = Array.from({ length: 30 }, () => "a".repeat(1000)).join("\n");
  const longest = readEntry(fields({ name: "Help pages", text: most }), place);
  assert.ok("input" in longest, "an import's most was refused");
  assert.deepEqual(readEntry(fields({ name: "Help pages", text: `${most}a` }), place), {
    problems: { text: "tooLong" },
  });
});

void test("an entry's skills left as shown stay as the entry holds them, a comma inside one included", () => {
  const place = { jobId: "3", entryId: "9" };
  const held = ["Sales, B2B", "SQL"];
  const untouched = readEntry(
    fields({ name: "Help pages", skills: "Sales, B2B, SQL" }),
    place,
    held,
  );
  assert.ok("input" in untouched, "a valid entry was refused");
  assert.deepEqual(untouched.input.skills, held);
  // Skills the person typed over are read as typed.
  const typed = readEntry(fields({ name: "Help pages", skills: "Sales, B2B, CSS" }), place, held);
  assert.ok("input" in typed, "a valid entry was refused");
  assert.deepEqual(typed.input.skills, ["Sales", "B2B", "CSS"]);
});

void test("an entry's skills an import wrote with a line break or spaces stay whole when left as shown", () => {
  const place = { jobId: "3", entryId: "9" };
  // A one-line field shows a skill without its line break, so what it gives back has none.
  const broken = ["Data,\n analysis", "SQL"];
  const shown = readEntry(
    fields({ name: "Help pages", skills: "Data, analysis, SQL" }),
    place,
    broken,
  );
  assert.ok("input" in shown, "a valid entry was refused");
  assert.deepEqual(shown.input.skills, broken);
  // A skill of spaces alone is no skill, and one with spaces around it loses them, as typed ones do.
  const padded = ["", " D3 "];
  const kept = readEntry(fields({ name: "Help pages", skills: ",  D3 " }), place, padded);
  assert.ok("input" in kept, "a valid entry was refused");
  assert.deepEqual(kept.input.skills, ["D3"]);
  // A space left at either end of the field changes no skill.
  const held = ["Sales, B2B", "SQL"];
  const spaced = readEntry(
    fields({ name: "Help pages", skills: " Sales, B2B, SQL " }),
    place,
    held,
  );
  assert.ok("input" in spaced, "a valid entry was refused");
  assert.deepEqual(spaced.input.skills, held);
});

void test("a line ends at a line feed, a carriage return or both, as the main process reads it", () => {
  assert.deepEqual(linesOf("Built charts.\rAdded tests.\r\nWrote docs.\n\n  Shipped.  "), [
    "Built charts.",
    "Added tests.",
    "Wrote docs.",
    "Shipped.",
  ]);
});

/** A job as My profile shows it, with the lines and skills an import kept on it. */
const CAFE = {
  id: "4",
  company: "Lantern Cafe",
  role: "Barista",
  work: { text: "Answered the tickets.", skills: ["Sales, B2B", "SQL"] },
  entries: [],
};

void test("a job's work form trims its text and reads its skills, up to what an import keeps", () => {
  assert.deepEqual(
    readWork(fields({ text: " Answered the tickets. ", skills: "SQL، Zendesk" }), CAFE),
    {
      input: { jobId: "4", text: "Answered the tickets.", skills: ["SQL", "Zendesk"] },
    },
  );
  assert.deepEqual(readWork(fields({}), CAFE), { input: { jobId: "4", text: "", skills: [] } });
  // An import keeps up to 30 lines of 1,000 characters on a job, each on a line of its own.
  const most = Array.from({ length: 30 }, () => "a".repeat(1000)).join("\n");
  assert.ok("input" in readWork(fields({ text: most }), CAFE), "an import's most was refused");
  assert.deepEqual(readWork(fields({ text: `${most}a` }), CAFE), {
    problems: { text: "tooLong" },
  });
});

void test("a job's skills left as shown stay as the job holds them, a comma inside one included", () => {
  assert.deepEqual(readWork(fields({ skills: "Sales, B2B, SQL" }), CAFE), {
    input: { jobId: "4", text: "", skills: ["Sales, B2B", "SQL"] },
  });
});

void test("a study may leave out either year, and takes Arabic digits", () => {
  assert.deepEqual(
    readStudy(fields({ what: " BSc in Computing ", where: "Northgate College", to: "٢٠١٩" }), null),
    {
      input: {
        studyId: null,
        what: "BSc in Computing",
        where: "Northgate College",
        from: null,
        to: "2019",
      },
    },
  );
  const both = readStudy(
    fields({ what: "BSc", where: "Northgate", from: "2016", to: "2019" }),
    "7",
  );
  assert.deepEqual(both, {
    input: { studyId: "7", what: "BSc", where: "Northgate", from: "2016", to: "2019" },
  });
});

void test("a study names every problem at once", () => {
  assert.deepEqual(readStudy(fields({ from: "16", to: "2019" }), null), {
    problems: { what: "required", where: "required", from: "year" },
  });
  const backwards = readStudy(
    fields({ what: "BSc", where: "Northgate", from: "2019", to: "2016" }),
    null,
  );
  assert.deepEqual(backwards, { problems: { to: "toBeforeFrom" } });
});

void test("a certification needs its name, and its issuer and year may be left out", () => {
  assert.deepEqual(readCertification(fields({ name: " Web accessibility " }), null), {
    input: { certificationId: null, name: "Web accessibility", issuer: "", year: null },
  });
  const read = readCertification(
    fields({ name: "A", issuer: " Inclusive Web Institute ", year: "٢٠٢١" }),
    "9",
  );
  assert.deepEqual(read, {
    input: { certificationId: "9", name: "A", issuer: "Inclusive Web Institute", year: "2021" },
  });
  assert.deepEqual(readCertification(fields({ year: "21" }), null), {
    problems: { name: "required", year: "year" },
  });
});
