// The agent fills an employer's form in eight languages, and what only the person gives stays
// theirs in each, also in one the guard has no words of (ARCHITECTURE §4.4). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { click, handoff, read, tabPage, toFill, turnsIn } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { actsInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LEFT = "Please check each step and fill your own numbers, then press the last button.";
/** Each step of the form: its first name, its town, what only the person gives, and its button. */
const STEPS = {
  German: { in: "de", first: "Vorname", town: "Wohnort", own: "Geburtsdatum", next: "Weiter" },
  French: {
    in: "fr",
    first: "Prénom",
    town: "Ville",
    own: "Numéro de sécurité sociale",
    next: "Suivant",
  },
  Spanish: { in: "es", first: "Nombre", town: "Ciudad", own: "DNI", next: "Siguiente" },
  Japanese: { in: "ja", first: "名", town: "市区町村", own: "マイナンバー", next: "次へ" },
  Hebrew: { in: "he", first: "שם פרטי", town: "עיר", own: "תעודת זהות", next: "הבא" },
  Hindi: { in: "hi", first: "पहला नाम", town: "शहर", own: "आधार नंबर", next: "अगला" },
  Turkish: { in: "tr", first: "Adınız", town: "Şehir", own: "T.C. Kimlik No", next: "İleri" },
} as const;
/** Steps whose words mix Latin letters with others, or hold the joiner Persian writes in words. */
const MIXED = {
  "Japanese with Latin letters": {
    in: "ja-mixed",
    first: "Eメール",
    town: "Web面接の会場",
    own: "カードNo",
    next: "次へ",
  },
  "Korean with Latin letters": {
    in: "ko-mixed",
    first: "E메일",
    town: "IT센터",
    own: "계좌No",
    next: "다음",
  },
  "Hindi with Latin letters": {
    in: "hi-mixed",
    first: "Emailपता",
    town: "Officeशहर",
    own: "आधारNumber",
    next: "अगला",
  },
  "Persian with joiners": {
    in: "fa-joined",
    first: "نام\u200Cخانوادگی",
    town: "شهر محل\u200Cکار",
    own: "شماره\u200Cی حساب",
    next: "بعدی",
  },
} as const;
// The guard has no table of Swahili, so it reads there what the agent says of each field.
const SWAHILI = { first: "Jina la kwanza", town: "Mji", own: "Namba ya kitambulisho" };
const KNOWN = "19900714-61104";
const NUMBER = "91-204-77";
const FIRST = "first name";
const TOWN = "town the person lives in";
const formIn = (...languages: readonly string[]) =>
  `${forms.pageUrl("languages")}?in=${languages.join(",")}`;
const noneSent = () =>
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );

const textbox = { kind: "type", role: "textbox" } as const;
const list = { kind: "select", role: "combobox" } as const;
const press = (name: string) => ({ kind: "click", role: "button", name }) as const;

for (const [language, step] of Object.entries({ ...STEPS, ...MIXED }))
  void test(
    `in ${language} the agent fills a text and a list and goes a step on, and "${step.own}" stays the person's`,
    LIMIT,
    async () => {
      const steps = [
        { ...textbox, name: step.first, text: "Rana" },
        { ...textbox, name: step.first, means: FIRST, text: "Rana" },
        { ...list, name: step.town, means: TOWN, option: "Lindau" },
        { ...textbox, name: step.own, text: NUMBER },
        press(step.next),
      ];
      const acted = { acted: true };
      assert.deepEqual(await actsInHost(freshFolder("languages"), formIn(step.in, "sw"), steps), {
        answers: [
          { refused: "needs_meaning" },
          acted,
          acted,
          { refused: "sensitive_field" },
          acted,
        ],
        kept: [
          `${step.in}-first: Rana`,
          `${step.in}-town: Lindau`,
          `${step.in}-own: `,
          "sw-first: ",
          "sw-town: ",
          `sw-own: ${KNOWN}`,
        ],
      });
      noneSent();
    },
  );

const act = (action: object) => ({ name: "ac_browser_act", arguments: { action } });
const field = (role: string, name: string, means?: string) => ({
  ref: { refOf: { role, name } },
  ...(means === undefined ? {} : { means }),
});
const type = (name: string, text: string, means?: string) =>
  act({ kind: "type", ...field("textbox", name, means), text });
const choose = (name: string, option: string, means: string) =>
  act({ kind: "select", ...field("combobox", name, means), option });

const { German } = STEPS;
const TURN = {
  calls: [
    read,
    type(German.first, "Rana", FIRST),
    choose(German.town, "Lindau", TOWN),
    type(German.own, NUMBER),
    click(German.next),
    read,
    type(SWAHILI.first, "Rana"),
    type(SWAHILI.first, "Rana", FIRST),
    choose(SWAHILI.town, "Marrow", TOWN),
    type(SWAHILI.own, NUMBER),
    type(SWAHILI.own, NUMBER, "national ID number"),
    // Said a second time as something else, it is still the person's.
    type(SWAHILI.own, NUMBER, "favourite number"),
    read,
    click("Tuma maombi"),
    handoff("sensitive_field", LEFT),
  ],
};

const Reply = Schema.Struct({
  isError: Schema.optionalKey(Schema.Boolean),
  content: Schema.Tuple([Schema.Struct({ text: Schema.String })]),
});
/** "acted" for an act the tab took, else which refusal its words are. */
function outcomeOf(reply: unknown): string {
  const { isError, content } = Schema.decodeUnknownSync(Reply)(reply);
  if (isError !== true) return "acted";
  const { text } = content[0];
  if (/only the person fills it/.test(text)) return "theirs";
  if (/Take the same act again with means/.test(text)) return "needs its meaning";
  return /does not click this button/.test(text) ? "their button" : text;
}

const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const treeOf = (reply: unknown) => Schema.decodeUnknownSync(Read)(reply).structuredContent.tree;

void test(
  "on a form in German and then Swahili the app's agent fills what it can say in English, an ID number and the last button stay the person's, and a read then hides the number",
  LIMIT,
  async () => {
    const form = formIn(German.in, "sw");
    const app = await appWith("languages", "en", turnsIn("en", form, [TURN]));
    try {
      const { page } = app;
      await toFill(page, messagesOf("en"), form, "handoff");
      await shown(page.getByText(LEFT));
      assert.deepEqual(await tabPage(app, form).evaluate("kept()"), [
        "de-first: Rana",
        "de-town: Lindau",
        "de-own: ",
        "sw-first: Rana",
        "sw-town: Marrow",
        `sw-own: ${KNOWN}`,
      ]);
      assert.deepEqual(heard(app.userData, "ac_browser_act").map(outcomeOf), [
        "acted",
        "acted",
        "theirs",
        "acted",
        "needs its meaning",
        "acted",
        "acted",
        "needs its meaning",
        "theirs",
        "theirs",
        "their button",
      ]);
      // Once the agent said that it is an ID, what the field holds stays out of the next read.
      const last = treeOf(heard(app.userData, "ac_browser_snapshot").at(-1));
      assert.match(
        last,
        /textbox "Namba ya kitambulisho"(?: \[active\])? \[ref=e\d+\]: \[hidden\]/,
      );
      assert.doesNotMatch(last, new RegExp(KNOWN));
      noneSent();
    } finally {
      await app.close();
    }
  },
);

const THEIRS = { handoff: "button_needs_human" };

for (const next of ["Weiter", "Siguiente", "次へ"])
  void test(
    `what a page sends after "${next}" waits for the person, and a button that sends, or goes on in a language with no table, is theirs`,
    LIMIT,
    async () => {
      const steps = [press("Bewerbung absenden"), press("Endelea"), press(next)];
      const folder = freshFolder("language-steps");
      assert.deepEqual(await actsInHost(folder, forms.pageUrl("language-steps"), steps), {
        answers: [THEIRS, THEIRS, { ...THEIRS, pagePosted: true }],
        kept: [next],
      });
      noneSent();
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
