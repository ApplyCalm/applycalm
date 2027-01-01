// Where the phone shows what the desktop shows, it says it in the desktop's own words.
import assert from "node:assert/strict";
import { test } from "node:test";
import desktopAr from "../../desktop/locales/ar/app.json" with { type: "json" };
import desktopEn from "../../desktop/locales/en/app.json" with { type: "json" };
import AGENTS from "../src/agent-names.json" with { type: "json" };
import ar from "../locales/ar/app.json" with { type: "json" };
import en from "../locales/en/app.json" with { type: "json" };

void test("the Arabic confirmation warns that taking the computer's version loses local edits", () => {
  assert.match(ar.clash.help, /^ستفقد ما غيّرته هنا/);
});

/** The desktop's words as the phone writes them, with the apostrophe of a printed text. */
const printed = (words: unknown): unknown =>
  typeof words === "string" ? words.replaceAll("'", "’") : words;

/** Every message of `messages` by its whole key. */
const flat = (messages: object, before = ""): [string, unknown][] =>
  Object.entries(messages).flatMap(([key, value]: [string, unknown]) =>
    typeof value === "object" && value !== null
      ? flat(value, `${before}${key}.`)
      : [[`${before}${key}`, value]],
  );

void test("the words of a card, a step and a stop are the desktop's, in both languages", () => {
  for (const [phone, desktop] of [
    [en, desktopEn],
    [ar, desktopAr],
  ] as const) {
    const theirs = new Map(flat(desktop));
    const { question, site, fit, cv, sentFile, pdf, picker, workspace } = phone;
    const { feed, run, errors, announce, composer, line, browser, status, record } = phone;
    const { findJobs, findPages, findAgain } = phone;
    const finds = { findJobs, findPages, findAgain };
    const cards = { question, site, fit, cv, sentFile, pdf, picker, workspace, ...finds };
    const said = { feed, run, errors, announce, composer, line, browser, status, record };
    const ours = flat({ ...cards, ...said });
    assert(ours.length > 90);
    for (const [key, words] of ours) assert.equal(words, printed(theirs.get(key)), key);
  }
});

void test("the phone names each agent and the company behind it as the desktop does", () => {
  for (const { settings } of [desktopEn, desktopAr]) {
    assert.deepEqual(AGENTS.names, settings.providers.names);
    assert.deepEqual(AGENTS.vendors, settings.providers.cli.vendors);
  }
});

void test("every apostrophe of the phone is the printed one", () => {
  for (const [key, words] of [...flat(en), ...flat(ar)])
    assert(typeof words === "string" && !words.includes("'"), key);
});
