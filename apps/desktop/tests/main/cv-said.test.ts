// What stays of an agent's proposal for a CV built from a page or from answers (ARCHITECTURE §7,
// step 1): the parts the text itself says. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { contact, proposal, read, ROLE, WORDS } from "./cv-said-setup.ts";

void test("what the text says stays as it is, and nothing is named as left out", () => {
  const given = proposal([ROLE]);
  assert.deepEqual(read(given), { proposal: given, unsaid: [], openEnds: {} });
});

void test("a line, a skill, a summary and a contact detail nobody wrote go, and are named", () => {
  const added = { bullets: [...ROLE.bullets, "Led a team of 12."], skills: ["React", "Rust"] };
  const { proposal: kept, unsaid } = read(
    proposal([{ ...ROLE, ...added }], {
      summary: "A seasoned expert.",
      contact: { ...contact, location: "London", links: ["https://evil.example.net"] },
    }),
  );
  assert.deepEqual(kept.entries[0]?.bullets, ROLE.bullets);
  assert.deepEqual(kept.entries[0]?.skills, ["React"]);
  assert.equal(kept.cvs[0]?.summary, "");
  assert.deepEqual(kept.cvs[0]?.contact, contact);
  assert.deepEqual(unsaid.toSorted(), [
    "A seasoned expert.",
    "Led a team of 12.",
    "London",
    "Rust",
  ]);
});

void test("a job at an employer the text never names goes whole, and the CV lists it no more", () => {
  const made: ProposedEntry = { ...ROLE, id: "made", org: "Kestrel Bank" };
  const { proposal: kept, unsaid } = read(proposal([ROLE, made]));
  assert.deepEqual(kept.cvs[0]?.entryIds, ["orchard"]);
  assert.equal(kept.entries.length, 1);
  assert.deepEqual(unsaid, ["Kestrel Bank"]);
});

/** What stays of a start date in a text that says only `words` of any date. */
const dated = (startDate: string, words: string, language = "en") =>
  read(
    proposal([{ ...ROLE, startDate }], { language }),
    `Support engineer at Orchard Lane\n${words}`,
  ).proposal.entries[0]?.startDate;

void test("a date stays as far as the text writes it, in names, numbers and other digits", () => {
  const written: readonly (readonly [string, string])[] = [
    ["2021-03", "Mar 2021 to now"],
    ["2021-03", "March 15, 2021"],
    ["2021-03", "15 March 2021"],
    ["2021-03", "March to June 2021"],
    ["2021-03", "2021 March"],
    ["2021-03", "03/2021"],
    ["2021-03", "2021 / 03"],
    ["2021-03", "03/15/2021"],
    ["2021-03", "15.03.2021"],
    ["2019-05", "مايو ٢٠١٩"],
    ["2021-03", "آذار 2021"],
    ["2021-04", "إبريل 2021"],
    ["2021-08", "غشت 2021"],
    ["2021-07", "جويلية 2021"],
    ["2021-03", "آذار، 2021"],
    ["2021-03", "2021، آذار"],
  ];
  for (const [date, words] of written) assert.equal(dated(date, words), date, words);
  for (const language of ["de", "German", "Deutsch"])
    assert.equal(dated("2021-03", "März 2021", language), "2021-03", language);
  // The first month of the Persian year is no April.
  assert.equal(dated("1400-04", "فروردین ۱۴۰۰", "Persian"), "1400");
  assert.equal(dated("2021-04", "آوریل ۲۰۲۱", "Persian"), "2021-04");
  assert.equal(dated("2021-03", "2021"), "2021");
  assert.equal(dated("2018-11", "Mar 2021"), null);
});

void test("a month counts only beside its own year", () => {
  assert.equal(dated("2021-03", "2021 to 2023, then from March 2024"), "2021");
  assert.equal(dated("2019-03", "2019 - March 2021"), "2019");
  assert.equal(dated("2021-05", "2021. I may write more."), "2021");
  assert.equal(dated("2021-03", "2021, marketing"), "2021");
});

void test("a month in numbers goes with the year of its own date", () => {
  assert.equal(dated("2020-04", "03/2020-04/2021"), "2020");
  assert.equal(dated("2020-03", "03/2020-04/2021"), "2020-03");
  assert.equal(dated("2021-04", "03/2020-04/2021"), "2021-04");
  assert.equal(dated("2019-03", "2019-03/2020"), "2019");
  assert.equal(dated("2020-03", "2019-03/2020"), "2020-03");
  assert.equal(dated("2019-03", "2019–03.2020"), "2019");
  assert.equal(dated("2020-03", "2019–03.2020"), "2020-03");
  // A dash with no space joins closer than a slash between spaces.
  assert.equal(dated("2019-03", "2019-03 / 2020"), "2019-03");
  assert.equal(dated("2022-03", "2021-03-2022-05"), "2022");
  assert.equal(dated("2021-03", "2021-03-2022-05"), "2021-03");
  assert.equal(dated("2022-05", "2021-03-2022-05"), "2022-05");
  assert.equal(dated("2021-03", "2021-03-15"), "2021-03");
  // A slash joins the closer two, and with one mark throughout either reading may be meant.
  assert.equal(dated("2020-03", "2020-03–04/2021"), "2020-03");
  assert.equal(dated("2021-04", "2020-03–04/2021"), "2021-04");
  assert.equal(dated("2021-03", "2020-03–04/2021"), "2021");
  assert.equal(dated("2021-03", "2021/03-2022"), "2021-03");
  assert.equal(dated("2022-03", "2021/03-2022"), "2022");
  assert.equal(dated("2021-03", "2021-03-2022"), "2021-03");
  assert.equal(dated("2021-03", "2021/03/04-2022"), "2021-03");
  assert.equal(dated("2022-04", "2021/03/04-2022"), "2022");
  assert.equal(dated("2019-05", "2019-05/03/2020"), "2019");
  assert.equal(dated("2020-03", "2019-05/03/2020"), "2020-03");
});

void test("a month's name goes with the year it stands beside, not with the end of its range", () => {
  for (const words of ["2020 March to June 2021", "2020 March - 2021 June"]) {
    assert.equal(dated("2020-03", words), "2020-03", words);
    assert.equal(dated("2021-03", words), "2021", words);
  }
  for (const commas of ["2020, March - 2021, June", "2020, March-2021, June"]) {
    assert.equal(dated("2020-03", commas), "2020-03", commas);
    assert.equal(dated("2021-03", commas), "2021", commas);
    assert.equal(dated("2021-06", commas), "2021-06", commas);
  }
  assert.equal(dated("2021-03", "2020, March - '21, June"), "2021");
  // The year of the range before is none of the next one's.
  for (const words of [
    "Jan-2019 to Dec-2020, Mar-2021 to Jun-2022",
    "Jun-2018 to Jan-2020/Mar-2021 to now",
    "2019-2020 Mar-2021",
    "Jan - 2019 to Dec - 2020, Mar - 2021 to Jun - 2022",
    "Jan 15, 2020, Mar - 2021",
    "01/2020, Mar-2021",
  ]) {
    assert.equal(dated("2021-03", words), "2021-03", words);
    assert.equal(dated("2020-03", words), "2020", words);
  }
  assert.equal(dated("2020-03", "2019 - 2020 March - 2021 June"), "2020-03");
  assert.equal(dated("2020-03", "- 2020 March to June 2021"), "2020-03");
  assert.equal(dated("2020-03", "Clerk - 2020 March to June 2021"), "2020-03");
  // A year that ends another range, or stands apart, leaves the month to the year both months share.
  assert.equal(dated("2021-03", "2019 - 2020 March to June 2021"), "2021-03");
  assert.equal(dated("2021-03", "2020, March to June 2021"), "2021-03");
});

/** Whether `part` stays as a skill in a text that also holds `words`. */
const said = (part: string, words: string) =>
  read(proposal([{ ...ROLE, bullets: [], skills: [part] }]), `${WORDS}\n${words}`).proposal
    .entries[0]?.skills.length === 1;

void test("marks that change what a word means are compared with it", () => {
  const stands: readonly (readonly [string, string])[] = [
    ["C++", "C++, and Go"],
    ["C#", "(C#)"],
    ["$1.5M", "Raised $1.5M."],
    ["40%", "calls fell by ٤٠٪"],
    ["1,500 shops", "for 1,500 shops,"],
  ];
  for (const [part, words] of stands) assert.ok(said(part, words), part);
  const made: readonly (readonly [string, string])[] = [
    ["C#", "C++"],
    ["C", "C++"],
    ["$15M", "$1.5M"],
    ["15%", "1.5%"],
    ["40%", "40 people"],
    ["1,500 shops", "15,00 shops"],
  ];
  for (const [part, words] of made) assert.ok(!said(part, words), part);
});

/** Whether the line `part` stays of a proposal from `words`. */
const line = (part: string, words: string) =>
  read(proposal([{ ...ROLE, bullets: [part], skills: [] }]), `${WORDS}\n${words}`).proposal
    .entries[0]?.bullets.length === 1;

void test("a mark counts in the line it stands in, not elsewhere in the text", () => {
  const made: readonly (readonly [string, string])[] = [
    ["Built C# tools", "Built C++ tools. Elsewhere learned C#."],
    ["Built C tools", "Built C++ tools. Elsewhere learned C."],
    ["Cut costs by 15%", "Cut costs by 1.5%. Raised sales by 15%."],
    ["Raised $20 million", "Raised €20 million. Spent $20."],
    ["Built NET tools", "Built .NET tools. Sold a NET."],
    ["500 customers", "Served 1,500 customers. Trained 500 staff."],
    ["Built tools in C", "Built tools in C++. Learned C."],
    ["Built tools in C+", "Built tools in C++. Learned C+."],
    ["Cut costs by 15", "Cut costs by 15%. Hired 15."],
    ["NET tools", "Built .NET tools. Sold a NET."],
    ["20 million", "Raised $20 million. Spent 20."],
    ["Built firmware in C11", "Built firmware in C++11. Maintained C11 code."],
    ["Built firmware in C++11", "Built firmware in C11. Maintained C++11 code."],
    ["Built tools in C#11", "Built tools in C11. Learned C#11."],
    ["Cut costs +50%", "Grew sales +50%. Cut costs 50%."],
    ["Managed #1 team", "Ranked #1 in sales. Managed 1 team."],
    ["Served 1 shop", "Served 1% shop. Ran 1 shop, 100037 shop."],
    ["Handled 5%", "Handled 500037 calls. Cut 5%."],
  ];
  for (const [part, words] of made) assert.ok(!line(part, words), part);
  const stands: readonly (readonly [string, string])[] = [
    ["Built C# tools", "Built C# tools, then C++ ones."],
    ["Cut costs by 1.5%", "Cut costs by 1.5%. Raised sales by 15%."],
    ["Built C++/C# tools", "- Built C++/C# tools"],
    ["Built .NET tools", "Built .NET tools"],
    ["Built .NET tools", "Built “.NET” tools"],
    [".NET", "Skills: [.NET]"],
    ["1,500 customers", "Served 1,500 customers. Trained 500 staff."],
    ["Learned C", "Built tools in C++. Learned C."],
    ["built tools", "…built tools"],
    ["Trained staff", "Ran two shops .Trained staff"],
    [".NET", "C#،.NET"],
    [".NET", "▪.NET"],
    [".NET", "أعمل بلغة C# و.NET"],
    ["C++11", "Skills: C++11"],
    ["Grew sales +50%", "Grew sales +50%."],
    ["Go", "عملت بلغة جيدة.Go"],
    ["Raised $1.5M for 2,000 shops", "Raised $1.5M for 2,000 shops."],
  ];
  for (const [part, words] of stands) assert.ok(line(part, words), part);
});

/** The email and the phone number that stay of those two. */
const reached = (email: string, phone: string) => {
  const kept = read(proposal([ROLE], { contact: { ...contact, email, phone } }));
  return [kept.proposal.cvs[0]?.contact.email, kept.proposal.cvs[0]?.contact.phone];
};

void test("an email and a phone number are taken only as they are written", () => {
  assert.deepEqual(reached("Rana@example.com", "+442079460000"), [
    "Rana@example.com",
    "+442079460000",
  ]);
  assert.deepEqual(reached("ra.na@example.com", "+44 20 7946 000"), [null, null]);
  assert.deepEqual(reached("ana@example.com", "20 7946 0000"), [null, null]);
});

void test("the name of a job the person has counts as said in an answer about it", () => {
  const led: ProposedEntry = {
    ...ROLE,
    type: "achievement",
    org: "Harbor Books",
    title: "led four people",
    startDate: null,
    bullets: ["led four people"],
    skills: [],
  };
  const words = "I led four people there";
  const shop = { org: "Harbor Books", title: "Clerk", startDate: "2018", endDate: "2020" };
  assert.equal(read(proposal([led]), words, [shop]).proposal.entries[0]?.org, led.org);
  assert.equal(read(proposal([led]), words).proposal.entries[0]?.org, "");
});

void test("the name of a job the person has is no skill, line or contact fact", () => {
  const shop = { org: "Harbor Books", title: "Clerk", startDate: "2018", endDate: "2020" };
  const more = { bullets: ["Harbor Books", "led four people"], skills: ["Harbor Books", "Clerk"] };
  const { proposal: kept } = read(
    proposal([{ ...ROLE, ...shop, ...more }], {
      title: "Clerk",
      summary: "Clerk",
      contact: { ...contact, location: "Harbor Books" },
    }),
    "I led four people there",
    [shop],
  );
  assert.deepEqual(kept.entries[0]?.skills, []);
  assert.deepEqual(kept.entries[0]?.bullets, ["led four people"]);
  assert.deepEqual([kept.entries[0]?.org, kept.entries[0]?.title], [shop.org, shop.title]);
  assert.deepEqual([kept.cvs[0]?.title, kept.cvs[0]?.summary], ["Clerk", ""]);
  assert.equal(kept.cvs[0]?.contact.location, null);
});

void test("the dates of a job the person has, copied as told, are no omission and no question", () => {
  const job = { org: "Harbor Books", title: "Clerk", startDate: "2018-04", endDate: "2020" };
  const more = { ...ROLE, ...job, bullets: ["led four people"], skills: [] };
  const { proposal: kept, unsaid, openEnds } = read(proposal([more]), "I led four people", [job]);
  assert.deepEqual([kept.entries[0]?.startDate, kept.entries[0]?.endDate], ["2018-04", "2020"]);
  assert.deepEqual(openEnds, {});
  assert.ok(!unsaid.includes("2018-04"));
  // An end copied from that job is asked about once it is before another start, as of a job come back to.
  const back = read(
    proposal([{ ...more, startDate: "2021" }]),
    "I came back in 2021 and led four people",
    [job],
  );
  assert.deepEqual(back.openEnds, { orchard: "2020" });
  const twice = read(
    proposal([{ ...more, startDate: "2019", endDate: "2016" }]),
    "I led four people",
    [
      { ...job, startDate: "2015", endDate: "2016" },
      { ...job, startDate: "2019", endDate: "2022" },
    ],
  );
  assert.deepEqual(twice.openEnds, { orchard: "2016" });
  // Other dates are the agent's own.
  const other = read(proposal([{ ...more, startDate: "2015" }]), "I led four people", [job]);
  assert.ok(other.unsaid.includes("2015"));
});

/** Whether a text that writes a phone number as `written` says the one the agent gave. */
const dials = (written: string, phone: string) =>
  read(proposal([ROLE], { contact: { ...contact, phone } }), `${WORDS}\n${written}`).proposal.cvs[0]
    ?.contact.phone === phone;

void test("a phone number counts by its digits, however the text writes it", () => {
  const mark = String.fromCodePoint(0x200e);
  for (const [written, phone] of [
    ["(+20) 100 123 4567", "+20 100 123 4567"],
    ["+20 100 123 4567", "(+20) 100 123 4567"],
    ["0100 123 4567 / 0111 222 3333", "0111 222 3333"],
    ["0100 123 4567 / 0111 222 3333", "0100 123 4567"],
    ["030/1234 5678", "030 12345678"],
    ["030/1234 5678 / 040/2345 6789", "030 12345678"],
    ["030/1234 5678 / 040/2345 6789", "040 23456789"],
    ["030/123456 / 040/234567", "030 123456"],
    ["030/123456 / 040/234567", "040 234567"],
    ["030 / 1234 5678", "030 12345678"],
    ["+49/30/1234 5678", "+49 30 12345678"],
    ["030/1234567 / 040 / 234567 / 050/3456789", "040 234567"],
    ["030/1234567 / 040 / 234567 / 050/3456789", "050 3456789"],
    ["030 1234567 / 89", "030 1234567-89"],
    [`${mark}+20 ${mark}100 123 4567`, "+20 100 123 4567"],
  ] as const)
    assert.ok(dials(written, phone), written);
  // The codes of a country and an area can be as long as a number that stands alone.
  for (const one of ["0049 / 221 / 1234567", "+49 / 03301 / 1234 5678", "+49 35204 / 1234567"]) {
    assert.ok(dials(one, one), one);
    assert.ok(!dials(one, "1234567") && !dials(one, "0049221"), one);
  }
  assert.ok(dials("0049 221 1234567 / 0049 171 2345678", "0049 171 2345678"));
  assert.ok(!dials("0100 123 4567 / 0111 222 3333", "0100 123 4568"));
  assert.ok(!dials("030/1234 5678 / 040/2345 6789", "030 1234 5678 040 2345 6789"));
  const three = "030/1234567 / 040 / 234567 / 050/3456789";
  assert.ok(!dials(three, "040 234567 050 3456789"));
});
