// What stands in for a Latin letter beside Latin ones, and what a press reaches when its name mixes
// two scripts. Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { isPersonsField } from "../../src/guard/odd.ts";
import { namesSending } from "../../src/guard/sends.ts";

const SITE = "https://orchard-lane.example/apply";
const CONTEXT = {
  page: SITE,
  confirmedSites: [SITE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const CHECK: Act = { kind: "check", ref: "h1", checked: true, means: "which one fits you" };
const RADIO: Element = {
  role: "radio",
  name: "Yes",
  tag: "input",
  type: "radio",
  inForm: true,
  hidden: true,
};
const BUTTON: Element = {
  role: "button",
  name: "Yes",
  tag: "button",
  type: "button",
  inForm: true,
  showsAnswer: true,
};
const ticks = (element: Element): boolean => decideAct(CHECK, element, CONTEXT).verdict === "allow";
/** The names of `names` the agent may tick as `element`. */
const ticked = (element: Element, names: readonly string[]) =>
  names.filter((name) => ticks({ ...element, name }));

void test("a run of letters that each look Latin is odd beside Latin ones, whichever of them it holds", () => {
  const names = [
    "Passpo尺干",
    "PASSPO尺亍",
    "Passw口尺刀",
    "巨呂AN",
    "闩呂AN",
    "C卂尺句",
    "IB闩ん",
  ];
  assert.deepEqual(
    names.filter((name) => !isPersonsField({ name })),
    [],
  );
});

void test("words of two letters and more that forms write beside Latin ones are not", () => {
  const names = [
    "PR中文",
    "IDカナ",
    "N1以上",
    "N2以下",
    "IT企业",
    "IT业界",
    "Web制作",
    "SNS運用",
    "PC操作",
    "GitHub地址",
    "CV上传",
    "IT分野",
  ];
  assert.deepEqual(
    names.filter((name) => isPersonsField({ name })),
    [],
  );
});

void test("an answer button whose name has a word of two scripts is not pressed, as a step's is not", () => {
  assert.deepEqual(ticked(BUTTON, ["Subm工干", "Subm王七", "Eメール", "申请Now", "次へNext"]), []);
  const plain = ["Yes", "メール", "Office 11 と Word", "تمام\u200Cوقت", "पूर्ण\u200Cकालिक"];
  assert.deepEqual(ticked(BUTTON, plain), plain);
});

void test("a hidden choice is not ticked when what is drawn for it holds an odd character", () => {
  for (const drawn of ["Subm\u0456t", "Subm工t", "Sub\u200Bmit", "Subm工干"])
    assert.equal(ticks({ ...RADIO, drawn: [drawn] }), false, drawn);
  for (const drawn of ["Tシャツ", "はい", "تمام\u200Cوقت"])
    assert.equal(ticks({ ...RADIO, drawn: [drawn] }), true, drawn);
});

void test("a hidden choice named for sending in two languages at once is none, wherever its words stand", () => {
  const names = [
    "申请Now",
    "Now申请",
    "申请 Now",
    "应聘Application",
    "応募Now",
    "応募Form",
    "今すぐApply",
  ];
  assert.deepEqual(ticked(RADIO, [...names, "지금Submit", "지원하기Now", "फ़ॉर्मSubmit"]), []);
  const answers = ["Tシャツ", "IT業界", "Webデザイナー", "LinkedIn프로필", "Email से", "PCの操作"];
  assert.deepEqual(ticked(RADIO, answers), answers);
});

void test("each word for sending of these languages sends beside an English word too", () => {
  const missed = LANGUAGES.filter(({ language }) =>
    ["Japanese", "Chinese", "Korean", "Hindi"].includes(language),
  ).flatMap(({ sends }) =>
    phrasesOf(sends)
      .map((phrase) => phrase.replace("=", ""))
      .flatMap((phrase) =>
        ["Now", "Job", "Application", "CV", "Form"].flatMap((word) => [
          `${phrase}${word}`,
          `${word}${phrase}`,
          `${phrase} ${word}`,
          `${word} ${phrase}`,
        ]),
      )
      .filter((name) => !namesSending(name, "radio") || !namesSending(name, "button")),
  );
  assert.deepEqual(missed, []);
});
