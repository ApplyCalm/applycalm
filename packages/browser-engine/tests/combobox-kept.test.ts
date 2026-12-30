import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Answer,
  holdsPick,
  lostPick,
  sameAnswer,
  showsPick,
  tookOut,
  typedStays,
} from "../src/combobox-kept.ts";

const EMPTY: Answer = {
  value: "",
  texts: ["Choose one"],
  named: [],
  there: true,
  chosen: false,
  several: false,
  open: true,
};
const SHUT: Answer = { ...EMPTY, open: false };
const OFFERED = ["Rake", "Spade", "Testland +99", "Otherland +98", "المنامة"];
const shows = (words: string, now: Answer, was: Answer = EMPTY) =>
  showsPick(words, { was, now }, OFFERED);

void test("a pick is kept once the field shows its words, in its text or beside it", () => {
  assert.equal(shows("Rake", { ...SHUT, value: "Rake" }), true);
  assert.equal(shows("Rake", { ...SHUT, texts: ["Rake"] }), true);
  assert.equal(shows("المنامة", { ...SHUT, texts: ["المنامة"] }), true);
  // One list of several picks, in one line.
  assert.equal(shows("Rake", { ...EMPTY, texts: ["Spade, Rake"] }), true);
  // A page may write a comma between the parts of an option that the option does not write.
  assert.equal(shows("Rake Long", { ...SHUT, texts: ["Rake, long"] }), true);
  assert.equal(shows("Rake", { ...EMPTY, chosen: true }), true);
});

void test("an option that shows no words is kept only when it says that it is chosen", () => {
  assert.equal(shows("", SHUT), false);
  assert.equal(shows("", { ...SHUT, texts: [] }, { ...SHUT, texts: [] }), false);
  assert.equal(shows("", { ...SHUT, value: "Rake" }), false);
  assert.equal(shows("", { ...EMPTY, chosen: true }), true);
  assert.equal(holdsPick("", { ...EMPTY, chosen: true }, SHUT), false);
});

void test("words that may be the field's name count only once they are new", () => {
  // The label around the field says "Rake", or a part beside it is labelled so.
  const label = { ...SHUT, named: ["Rake"] };
  assert.equal(shows("Rake", label, label), false);
  assert.equal(shows("Rake", label), true);
  assert.equal(holdsPick("Rake", { ...EMPTY, chosen: true }, label), false);
});

void test("a pick the field does not show is not kept", () => {
  assert.equal(shows("Rake", EMPTY), false);
  assert.equal(shows("Rake", SHUT), false);
  assert.equal(shows("Rake", { ...SHUT, value: "Spade" }), false);
  assert.equal(shows("Rake", { ...SHUT, texts: ["Rakes are out"] }), false);
  // The words typed to find the option stand in the field while its list is open.
  const typed = { ...EMPTY, value: "Rake" };
  assert.equal(shows("Rake", typed, typed), false);
  assert.equal(shows("Rake", { ...typed, open: false }, typed), true);
  // An option that said before the press that it was chosen says nothing new.
  const chosen = { ...EMPTY, chosen: true };
  assert.equal(shows("Rake", chosen, chosen), false);
});

void test("a short form of the option counts, and another option's words never do", () => {
  assert.equal(shows("Testland +99", { ...SHUT, value: "+99" }), true);
  assert.equal(shows("Testland (+99)", { ...SHUT, value: "+99" }), true);
  assert.equal(shows("Harbour, Testland", { ...SHUT, value: "Harbour" }), true);
  assert.equal(shows("المحرق، البحرين", { ...SHUT, value: "المحرق" }), true);
  assert.equal(shows("المحرق؛ البحرين", { ...SHUT, value: "المحرق" }), true);
  assert.equal(shows("Testland +99", { ...SHUT, value: "+98" }), false);
  assert.equal(shows("Testland +99", { ...SHUT, value: "+9" }), false);
  assert.equal(shows("Rake Spade", { ...SHUT, value: "Spade" }), false);
  // It must be new, as the field's own help may hold such a word.
  const help = { ...EMPTY, texts: ["Testland"] };
  assert.equal(shows("Testland +99", { ...help, open: false }, help), false);
});

void test("an option with a comma of its own is one answer, and not the options before and after it", () => {
  const offered = ["Harbour", "Harbour, West", "North"];
  const kept = (words: string, texts: readonly string[]) =>
    showsPick(words, { was: EMPTY, now: { ...SHUT, texts } }, offered);
  assert.equal(kept("Harbour", ["Harbour, West"]), false);
  assert.equal(kept("Harbour", ["harbour , west"]), false);
  assert.equal(kept("Harbour", ["North, Harbour, West"]), false);
  assert.equal(kept("Harbour, West", ["Harbour, West"]), true);
  // The field shows both, or picks of a list that has no such option.
  assert.equal(kept("Harbour", ["Harbour, West, Harbour"]), true);
  assert.equal(kept("Harbour", ["North, Harbour"]), true);
  assert.equal(kept("North", ["Harbour, West, North"]), true);
  // What stands beside the field runs on from its words, as the page puts nothing between them.
  assert.equal(kept("Harbour", ["Harbour, WestRequired"]), false);
  assert.equal(kept("Harbour", ["Harbour, West×"]), false);
  assert.equal(kept("Harbour", ["NorthHarbour, West"]), false);
  const wide = { was: EMPTY, now: { ...SHUT, texts: ["Harbour, Western"] } };
  assert.equal(showsPick("Harbour", wide, [...offered, "Western"]), true);
  // Two picks joined by another mark than the option has.
  assert.equal(kept("Harbour", ["Harbour; West"]), true);
  assert.equal(kept("Harbour", ["Harbour，West"]), false);
  // An option that ends in a comma does not stand where the text ends without one.
  const open = { was: EMPTY, now: { ...SHUT, texts: ["North, Harbour"] } };
  assert.equal(showsPick("Harbour", open, ["North", "Harbour", "Harbour,"]), true);
  // The list opens with its keys on the option before, and calls it chosen.
  const start = { ...SHUT, texts: ["Harbour, West"] };
  const chosen = { ...EMPTY, chosen: true };
  assert.equal(holdsPick("Harbour", chosen, start, offered), false);
  assert.equal(holdsPick("Harbour, West", chosen, start, offered), true);
});

void test("another option's exact words are no short form, wherever in the list it stands", () => {
  // Two were chosen, and the press left the one the option's words begin with.
  const was = { ...EMPTY, several: true, chosen: true, texts: ["2 chosen"] };
  const now = { ...was, chosen: false, texts: ["React"] };
  // The other one can stand past the first options of a long list, which alone are told of.
  const [first, every] = [["React Native"], ["React Native", "Kit", "React"]];
  assert.equal(showsPick("React Native", { was, now }, first, every), false);
  assert.equal(tookOut(was, now), true);
  const kept = { ...was, texts: ["React"] };
  assert.equal(showsPick("React Native", { was, now: kept }, ["React Native"]), true);
  // A list can call the option its keys stand on chosen, and clears that as it closes.
  const end = { ...kept, chosen: false, open: false };
  assert.equal(lostPick("React Native", { was, now: kept, end }, ["React Native"]), false);
  // In whatever letters the field shows it, or shortened itself, as both are here.
  const small = { ...was, chosen: false, texts: ["react"] };
  assert.equal(showsPick("React Native", { was, now: small }, first, every), false);
  const [states, all] = [["Cambridge (US)"], ["Cambridge (US)", "Kit", "Cambridge (UK)"]];
  const left = { ...was, chosen: false, texts: ["Cambridge"] };
  assert.equal(showsPick("Cambridge (US)", { was, now: left }, states, all), false);
  // One pick replaces the last, so there the options told of decide, as for a country's code.
  assert.equal(
    showsPick("Cambridge (US)", { was, now: { ...left, several: false } }, states, all),
    true,
  );
  // Its own words are the answer, whatever the list says of it.
  const shown = { ...now, texts: ["React Native"] };
  assert.equal(showsPick("React Native", { was, now: shown }, ["React Native"]), true);
});

void test("a pick its option tells of is kept or lost by what the closed field shows", () => {
  const [first, every] = [["React Native"], ["React Native", "Kit", "React"]];
  const now = { ...EMPTY, chosen: true, texts: ["React", "1 chosen"] };
  const lost = (end: Partial<typeof EMPTY>) =>
    lostPick("React Native", { was: EMPTY, now, end: { ...SHUT, ...end } }, first, every);
  // The short words of the open list make place for the whole ones.
  assert.equal(lost({ value: "React Native" }), false);
  assert.equal(lost({ texts: ["React"], chosen: true }), false);
  // Another option took its place, and the count beside it stays.
  assert.equal(lost({ texts: ["Angular", "1 chosen"], there: false }), true);
});

void test("two options that differ only in their marks are told apart", () => {
  const now = { ...SHUT, texts: ["C#"] };
  assert.equal(showsPick("C++", { was: EMPTY, now }, ["C#", "C++"]), false);
  assert.equal(showsPick("C#", { was: EMPTY, now }, ["C#", "C++"]), true);
});

void test("a picked option of a list with several picks is not pressed again", () => {
  const chosen = { ...EMPTY, chosen: true };
  const several = { ...chosen, several: true };
  assert.equal(holdsPick("Rake", several, { ...SHUT, texts: ["Spade, Rake"] }), true);
  // Such a list may call the option its keys stand on chosen too.
  assert.equal(holdsPick("Rake", several, { ...SHUT, texts: ["Spade"] }), false);
  assert.equal(holdsPick("Rake", several, SHUT), false);
  assert.equal(holdsPick("Rake", chosen, { ...SHUT, texts: ["Spade, Rake"] }), true);
  assert.equal(holdsPick("Rake", { ...EMPTY, several: true }), false);
  // A list may call the option its keys stand on chosen, though the field showed another before, or
  // shows the words only because the agent typed them.
  assert.equal(holdsPick("Rake", chosen, { ...SHUT, texts: ["Spade"] }), false);
  assert.equal(holdsPick("Rake", { ...chosen, value: "Rake" }, SHUT), false);
  assert.equal(holdsPick("Rake", { ...chosen, value: "Rake" }), false);
});

void test("an answer is as it was when its value and words are", () => {
  assert.equal(sameAnswer(EMPTY, { ...SHUT, chosen: true }), true);
  assert.equal(sameAnswer(EMPTY, { ...EMPTY, value: "Rake" }), false);
  assert.equal(sameAnswer(EMPTY, { ...EMPTY, texts: ["Rake"] }), false);
});

const lost = (now: Answer, end: Answer, was: Answer = EMPTY) =>
  lostPick("Rake", { was, now, end }, OFFERED);

void test("a pick is lost once the key that closed its list took it back", () => {
  assert.equal(lost({ ...EMPTY, value: "Rake" }, SHUT), true);
  assert.equal(lost({ ...EMPTY, value: "Rake" }, { ...SHUT, value: "Rake" }), false);
  assert.equal(lost({ ...EMPTY, texts: ["Rake"] }, { ...SHUT, texts: ["Rake"] }), false);
  // The words typed still stand in the field, and the answer beside them went.
  const typed = { ...EMPTY, value: "Rake" };
  assert.equal(lost({ ...typed, texts: ["Rake"] }, { ...typed, open: false }, typed), true);
  // Its words moved from the field to a part beside it.
  assert.equal(lost({ ...EMPTY, value: "Rake" }, { ...SHUT, texts: ["Rake"] }), false);
});

void test("an option that only said it was chosen is no pick once its list closed on nothing", () => {
  const lit = { ...EMPTY, chosen: true };
  assert.equal(lost(lit, { ...SHUT, there: false }), true);
  assert.equal(lost(lit, { ...SHUT, chosen: true }), false);
  // The words typed to find it are its own, and stay as the answer.
  const typed = { ...EMPTY, value: "Rake" };
  assert.equal(
    lost({ ...typed, chosen: true }, { ...typed, open: false, there: false }, typed),
    false,
  );
});

void test("a pick only its option told of is lost once the option or what came with it is gone", () => {
  const now = { ...EMPTY, texts: ["2 chosen"], chosen: true };
  const count = { ...SHUT, texts: ["2 chosen"] };
  assert.equal(lost(now, { ...count, chosen: true }), false);
  assert.equal(lost(now, { ...count, there: false }), false);
  assert.equal(lost(now, count), true);
  assert.equal(lost(now, { ...SHUT, there: false }), true);
});

void test("a press that took a pick out of a list with several is told from one that did not", () => {
  const several = { ...EMPTY, several: true };
  assert.equal(tookOut({ ...several, chosen: true }, several), true);
  assert.equal(tookOut({ ...several, chosen: true }, { ...several, there: false }), false);
  assert.equal(tookOut(several, several), false);
  assert.equal(tookOut({ ...EMPTY, chosen: true }, EMPTY), false);
});

const stays = (was: Answer, now: Answer, words = "Rake") =>
  typedStays(words, { was, now }, " Rake ");

void test("the words typed stay in the field only when the answer shows beside them", () => {
  const typed = { ...EMPTY, value: "Rake" };
  const chip = { ...typed, texts: ["Rake"] };
  assert.equal(stays({ ...typed, several: true }, { ...chip, several: true }), true);
  assert.equal(stays({ ...typed, several: true }, { ...typed, several: true }), false);
  // They can be the answer itself in a list with one pick.
  assert.equal(stays(typed, chip), false);
  assert.equal(stays(typed, { ...typed, texts: ["Long rake"] }, "Long rake"), true);
  assert.equal(stays(typed, { ...chip, value: "", several: true }), false);
});

void test("a list that writes its options in wide marks or with no spaces shows them short too", () => {
  const offered = [
    "日本（+81）",
    "韓国(+82)",
    "東京都／関東",
    "東京都・大阪府",
    "中国 +86",
    "Kenya(+254)",
    "台湾＋８８６",
    "香港･九龍",
  ];
  const picks: readonly (readonly [string, string])[] = [
    ["日本（+81）", "+81"],
    ["日本（+81）", "日本"],
    ["日本（+81）", "日本(+81)"],
    ["韓国(+82)", "+82"],
    ["東京都／関東", "関東"],
    ["Kenya(+254)", "+254"],
    ["中国 +86", "＋８６"],
    ["台湾＋８８６", "+886"],
    ["台湾＋８８６", "台湾"],
    ["香港･九龍", "九龍"],
  ];
  for (const [words, text] of picks)
    assert.equal(
      showsPick(words, { was: EMPTY, now: { ...SHUT, texts: [text] } }, offered),
      true,
      text,
    );
  // One list of several picks, in one line.
  const both = { ...EMPTY, texts: ["日本（+81）、韓国(+82)"] };
  assert.equal(showsPick("韓国(+82)", { was: EMPTY, now: both }, offered), true);
  for (const text of ["+8", "本", "東京", "東京都", "韓国"])
    assert.equal(
      showsPick("日本（+81）", { was: EMPTY, now: { ...SHUT, texts: [text] } }, offered),
      false,
      text,
    );
});

void test("a short form that fits two options proves neither, however each writes it", () => {
  const offered = [
    "Canada（+1）",
    "United States（+1）",
    "Kazakhstan (+7)",
    "Russia +7",
    "Canada, west",
    "Egypt（+20）",
    "Area 10²",
    "Area 102",
  ];
  const shown = (words: string, one: Partial<Answer>) =>
    showsPick(words, { was: EMPTY, now: { ...SHUT, ...one } }, offered);
  for (const one of [{ value: "+1" }, { texts: ["+1"] }, { texts: ["＋１"] }, { named: ["+1"] }])
    for (const words of ["Canada（+1）", "United States（+1）"])
      assert.equal(shown(words, one), false);
  assert.equal(shown("Kazakhstan (+7)", { value: "+7" }), false);
  assert.equal(shown("Russia +7", { value: "+7" }), false);
  assert.equal(shown("Canada（+1）", { value: "Canada" }), false);
  assert.equal(shown("Area 10²", { value: "Area 102" }), false);
  assert.equal(shown("Area 10²", { value: "102" }), false);
  assert.equal(shown("Area 10²", { value: "10²" }), true);
  assert.equal(shown("Canada（+1）", { value: "Canada (+1)" }), true);
  assert.equal(shown("United States（+1）", { texts: ["United States"] }), true);
  assert.equal(shown("Egypt（+20）", { value: "+20" }), true);
});

void test("an accent written as a mark of its own is the same letter as one written with it", () => {
  const [one, two] = ["Qu\u00E9bec", "Que\u0301bec"];
  const offered = ["Quebec City", "Ontario"];
  for (const [words, shown] of [
    [one, two],
    [two, one],
  ] as const) {
    const kept = (now: Answer, was = EMPTY) => showsPick(words, { was, now }, [...offered, words]);
    assert.equal(kept({ ...SHUT, value: shown }), true);
    assert.equal(kept({ ...EMPTY, texts: [shown] }), true);
    assert.equal(kept({ ...EMPTY, texts: [`Ontario, ${shown}`] }), true);
    // The page wrote the words it had before in the other form, so nothing is new.
    const had = { ...EMPTY, texts: [shown] };
    assert.equal(kept({ ...EMPTY, texts: [words] }, had), false);
    assert.equal(holdsPick(words, { ...EMPTY, chosen: true }, { ...SHUT, value: shown }), true);
    assert.equal(sameAnswer({ ...SHUT, texts: [words] }, { ...SHUT, texts: [shown] }), true);
    const now = { ...SHUT, value: shown, texts: ["Ontario"] };
    assert.equal(typedStays("Ontario", { was: EMPTY, now }, words), true);
    const reads = { was: EMPTY, now: { ...SHUT, value: shown }, end: { ...SHUT, value: words } };
    assert.equal(lostPick(words, reads, offered), false);
  }
  // Another option's words stay another option's, with an accent or none.
  assert.equal(
    showsPick(one, { was: EMPTY, now: { ...SHUT, value: "Quebec" } }, [one, "Quebec"]),
    false,
  );
});
