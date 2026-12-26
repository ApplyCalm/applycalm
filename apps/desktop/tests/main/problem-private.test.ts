// The kinds of private words a problem report seems to hold, which the dialog names (PRIVACY.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { privateIn } from "../../src/main/problem-private.ts";

// Made-up data only (AGENTS.md, rule 8).
const PERSON = {
  name: "Mona Haddad",
  email: "mona@example.com",
  phone: "+20 100 555 0123",
  companies: ["Kestrel Maps", "HP", "شركة النورس", "C++ Labs", "  "],
};
const ARABIC = { ...PERSON, name: "منى حدّاد" };
// Keys made as the test runs, so no scan of the repository takes them for real ones.
const madeUp = (length: number) => "a1B2".repeat(length).slice(0, length);
const SIGNED = ["eyJ", "eyJ", ""].map((start) => start + madeUp(20)).join(".");
const NOBODY = { name: "", email: "", phone: "", companies: [] };
const held = (text: string, person = PERSON) => privateIn(text, person);

void test("each kind is named, in English and in Arabic", () => {
  for (const [text, kind] of [
    ["Write to someone.else@example.org", "email"],
    ["راسلني على someone@example.org", "email"],
    [`The key sk-${madeUp(20)} failed`, "key"],
    [`ghp_${madeUp(36)}`, "key"],
    ["password: hunter2-made-up", "key"],
    ["API_KEY=made-up-value-1", "key"],
    [SIGNED, "key"],
    ["كلمة المرور: lavender77", "key"],
    ["كلمة السر = خزامى77", "key"],
    ["كلمة المُرور: lavender77", "key"],
    ["Contraseña: lavender77", "key"],
    ['{"password": "lavender77"}', "key"],
    ["'api_key' = 'made-up-value-1'", "key"],
    ["Mot de passe : lavender77", "key"],
    ["It fails on https://jobs.example/kestrel/42", "link"],
    ["يتوقف عند www.jobs.example/42", "link"],
    ["Read /Users/mona/cv.pdf", "path"],
    ["Read /home/mona/cv.pdf", "path"],
    ["Read ~/Documents/cv.pdf", "path"],
    ["Read C:\\Users\\mona\\cv.pdf", "path"],
    ["Read D:/Work/Applications/cv.pdf", "path"],
    ["الملف /Users/منى/سيرة.pdf", "path"],
    ["My name is mona  haddad.", "name"],
    ["Call 0100 555-0123", "phone"],
    ["رقمي ٠١٠٠ ٥٥٥ ٠١٢٣", "phone"],
    ["The form of kestrel maps stays empty", "company"],
    ["The form at HP stays empty", "company"],
    ["نموذج بشركة النورس فارغ", "company"],
    ["It asks about C++ Labs.", "company"],
  ] as const)
    assert.deepEqual(held(text), [kind], text);
  assert.deepEqual(held("اسمي منى حداد", ARABIC), ["name"]);
});

void test("a phone number is known by its last seven digits, as where a town's numbers have no more", () => {
  const person = { ...PERSON, phone: "+354 555 0123" };
  assert.deepEqual(held("Call 555 0123", person), ["phone"]);
  assert.deepEqual(held("Call 555 012", person), []);
});

void test("several kinds come in one order, each once", () => {
  const text = "Kestrel Maps, https://a.example https://b.example, mona@example.com, Mona Haddad";
  assert.deepEqual(held(text), ["name", "email", "link", "company"]);
});

void test("ordinary words, and the details themselves, name none", () => {
  for (const text of [
    "",
    "The CV preview stays empty after I press Fit. It worked in 0.1.0 and/or before.",
    "تبقى معاينة السيرة الذاتية فارغة بعد الضغط على زر الملاءمة",
    "I pressed Submit 3 times at 11:14 on 2026-12-04",
    "Kestrel is a bird, and maps are maps. The hp of a car",
    "The password field stays empty: nothing shows",
    "حقل كلمة المرور يبقى فارغًا: لا يظهر شيء",
    "Mona wrote it",
    "Kestrel Mapsters and Simona Haddadi",
    [
      "ApplyCalm: 0.1.0",
      "Platform: darwin (arm64)",
      "AI tools: codex 0.162.0",
      "Last errors:",
      "2026-12-04T11:18:41.007Z jobAction TypeError ENOENT",
      "  chunks/profile-1a2b3c.js:3:9",
    ].join("\n"),
  ])
    assert.deepEqual(held(text), [], text);
});

void test("an empty profile names nothing", () => {
  assert.deepEqual(held("Hello 123 4567", NOBODY), []);
  assert.deepEqual(held("Hello 12", { ...NOBODY, phone: "12" }), []);
});
