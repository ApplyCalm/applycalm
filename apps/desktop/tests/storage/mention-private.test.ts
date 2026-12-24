// Which entries and saved answers hold a fact only the person may give, so no message box offers
// them and no agent is given them with a mention (docs/T3_FEATURES.md §3).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry } from "@applycalm/core/profile";
import { shareable, shareableAnswers } from "../../src/main/mention-private.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: StoredEntry = {
  id: 1,
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript"],
  useInCvs: true,
  roleId: null,
};

type Parts = Partial<Pick<StoredEntry, "title" | "org" | "bullets" | "skills">>;
const entries = (each: readonly Parts[]) =>
  each.map((parts, at) => ({ ...ROLE, ...parts, id: at }));
const bullets = (...lines: readonly string[][]) => lines.map((bullet) => ({ bullets: bullet }));

void test("work at a bank or with passwords is no sensitive fact", async () => {
  const work = entries([
    ...bullets(
      ["Opened 30 customer bank accounts a week"],
      ["Managed password resets for 300 staff"],
      ["Kept the CI/CD of 12 services"],
      ["Rebuilt the password reset flow", "Served 250000 users in 2023"],
      ["Checked passports at gate 12", "Moved 1,200,000 records to a new store"],
      ["Bank reconciliation", "Worked there 2019-2021"],
    ),
    { skills: ["CI/CD", "Password management", "OAuth2", "Social security"] },
    { skills: ["Password auditing", "Password hygiene", "Password cracking"] },
    { skills: ["Password reset automation", "Password policy compliance"] },
    { title: "Software Engineer", org: "Fernbrook Bank", bullets: ["Upgraded Java 17.0.2"] },
    { title: "Passport Officer", org: "Home Office", bullets: ["Read 400 applications a day"] },
    { title: "Password Manager", org: "Side project", bullets: ["Wrote it in Rust"] },
    { title: "محاسب", org: "بنك فيرنبروك", bullets: ["راجعت حسابات ٣٠٠ عميل"] },
  ]);
  assert.deepEqual(await shareable(work), work);
});

void test("a line of an entry that holds a private value keeps the entry back, with or without a colon or digits", async () => {
  const facts = entries([
    ...bullets(
      ["Bank account: 12345678"],
      ["Password: Fernbrook!7"],
      ["Date of birth 14 May 1990"],
      ["National ID 29001011234567"],
      ["رقم جواز السفر ٢٩٠٠١٠١١"],
      ["Password lavender!7"],
      ["Password lavender"],
      ["My password is lavender"],
      ["The password for the portal is hunter2"],
      ["The password for the portal is lavender"],
      ["Drew the maps. The WiFi password at home was lavender. Kept them."],
      ["La contraseña del portal de la oficina es lavanda"],
      ["Das Passwort für das Portal im Büro ist Lavendel"],
      ["كلمة المرور لبوابة المكتب في القاهرة هي لافندر"],
      ["كلمة المرور لافندر"],
      ["Drew the maps. Password lavender!7. Kept them."],
    ),
    { skills: ["TypeScript", "Password lavender!7"] },
    { skills: ["TypeScript", "Password lavender"] },
    { skills: ["Password manager lavender"] },
    { title: "Password lavender!7" },
    { title: "Home WiFi password", bullets: ["lavender"] },
  ]);
  assert.deepEqual(await shareable(facts), []);
});

void test("a private label and its value in two places of an entry keep it back", async () => {
  const facts = entries([
    ...bullets(
      ["Passport number", "AB1234567"],
      ["Passport", "AB1234567"],
      ["National ID", "2900 1011 2345 67"],
      ["Date of birth", "14 May 1990"],
      ["جواز السفر", "٢٩٠٠١٠١١"],
      ["Drew the maps", "Passport", "Kept them", "AB1234567"],
    ),
    { title: "Passport", org: "Home", bullets: ["AB1234567"] },
    { title: "Passport", org: "AB1234567", bullets: [] },
    { title: "Passport", org: "Home", bullets: ["The number is AB1234567"] },
  ]);
  assert.deepEqual(await shareable(facts), []);
});

// Each name ends with a full stop or stands far from its value, so no part alone says what it is.
const WHOLE = [
  "D.O.B. 14 May 1990, Cairo, Egypt",
  "Passport no. 1234567, issued in Cairo",
  "Office PIN no. 4271 for the side door",
  "Date of birth is the fourteenth of May nineteen ninety. Updated: Monday.",
  "تاريخ الميلاد الرابع عشر من مايو. آخر تحديث: الاثنين.",
  "جواز سفر رقم. 1234567، صدر في القاهرة",
  "Reisepass Nr. 1234567, ausgestellt in Berlin",
  "Geburtsdatum der vierzehnte Mai. Stand: Montag.",
];

void test("a line is read whole too, so a name that ends with a full stop keeps its value back", async () => {
  const lines = entries([
    ...WHOLE.map((line) => ({ bullets: [line] })),
    ...WHOLE.map((line) => ({ bullets: [`Drew the maps\n${line}`] })),
    // One line breaks off before the value, so only the whole bullet says what it is.
    { bullets: ["Passport no.\n1234567, issued in Cairo"] },
  ]);
  assert.deepEqual(await shareable(lines), []);
});

void test("what amounts to work stays offered beside a number, a date or a password in it", async () => {
  const work = entries([
    { title: "Account Manager", org: "Fernbrook", bullets: ["Grew sales to 12 000 000 EUR"] },
    { title: "Account Manager", org: "Fernbrook", bullets: ["Handled 10000000 requests"] },
    { title: "Account Manager", org: "Fernbrook", bullets: ["2021-03-01"] },
    { title: "Account Manager", org: "Fernbrook", bullets: ["1 March 2021", "From March 1, 2021"] },
    { title: "National Sales Director", org: "Fernbrook", bullets: ["Budget 1 200 000"] },
    { title: "مدير حسابات", org: "فيرنبروك", bullets: ["ميزانية ٥٠٠٠٠", "٢٠٢١-٠٣-٠١"] },
    { title: "Passport Officer", org: "Home Office", bullets: ["Budget 50000"] },
    { bullets: ["Handled 10000000 requests"], skills: ["Routing"] },
    ...bullets(
      ["Implemented password resets"],
      ["Wrote the password policy"],
      ["The password reset flow is used by 300 staff"],
      ["إعادة تعيين كلمة المرور"],
      ["Restablecimiento de contraseña"],
    ),
  ]);
  assert.deepEqual(await shareable(work), work);
});

void test("where a number or a password could be either, the entry is kept back", async () => {
  const either = entries([
    { title: "Account Manager", org: "Fernbrook", bullets: ["Handled 12345678 requests"] },
    { title: "Passport", org: "Home", bullets: ["50000"] },
    ...bullets(
      ["Date of birth", "1990-05-14"],
      ["تاريخ الميلاد", "١٤/٥/١٩٩٠"],
      ["Geburtsdatum", "14. Mai 1990"],
      ["Fecha de nacimiento", "14 de mayo de 1990"],
      ["National ID", "No 2900 101 000 11"],
      ["Home password", "lavender"],
      ["Password manager lavender"],
    ),
  ]);
  assert.deepEqual(await shareable(either), []);
});

const saved = (question: string, answer: string) => ({ question, answer, language: "en" });

void test("a saved answer goes only when neither its question nor its own words hold a private fact", async () => {
  const plain = [
    saved("When could you start?", "From 1 March 2027"),
    saved("Why do you want to work here?", "I kept the CI/CD of 12 services at a bank."),
    saved("Do you have a passport?", "Yes"),
    saved("What salary do you expect?", "45000"),
  ];
  const facts = [
    saved("What is your passport number?", "X1234567"),
    saved("Anything else we should know?", "My passport number is X1234567"),
    saved("Anything else we should know?", "Password lavender!7"),
    saved("Anything else we should know?", "The password for my old portal is lavender"),
    saved("Anything else we should know?", "Passport\nX1234567"),
    saved("Do you have a passport?", "Yes, X1234567"),
    ...WHOLE.map((line) => saved("Anything else we should know?", line)),
  ];
  assert.deepEqual(await shareableAnswers([...facts, ...plain]), plain);
});

void test("a long entry and a long answer are read in parts, within the reader's time", async () => {
  const prose = Array.from({ length: 80 }, (_, at) => `Drew map ${at + 1000} of the city: north.`);
  const long = entries(bullets([prose.join(" ")], prose.slice(0, 20)));
  assert.deepEqual(await shareable(long), long);
  const answer = saved("Why do you want to work here?", prose.join(" "));
  assert.deepEqual(await shareableAnswers([answer]), [answer]);
});
