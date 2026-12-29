// The "/" menu of the message box, by T3 Code's rules (composerTrigger.ts, composerCommandKey.ts,
// composerSlashCommandSearch.ts and composerMenuHighlight.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  highlighted,
  isCommand,
  maybeMonth,
  menuKey,
  type MenuKeyPress,
  offered,
  sideQuestion,
  slashAt,
  slashInside,
  withoutSlash,
} from "../../../src/renderer/workspace/slash-commands.ts";

const press = (key: string, more: Partial<MenuKeyPress> = {}): MenuKeyPress => ({
  key,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  isComposing: false,
  keyCode: 0,
  ...more,
});

void test("a slash opens the menu only as the box's first word, up to the caret", () => {
  assert.deepEqual(slashAt("/", 1), { query: "", start: 0, end: 1 });
  assert.deepEqual(slashAt("  /cl", 5), { query: "cl", start: 2, end: 5 });
  // Written before words that were there, it searches with what stands before the caret.
  assert.deepEqual(slashAt("/Lead with maps", 1), { query: "", start: 0, end: 1 });
  assert.equal(slashAt("Lead /", 6), undefined);
  assert.equal(slashAt("/clear now", 10), undefined);
  assert.equal(slashAt("", 0), undefined);
  assert.equal(slashAt("/clear", 0), undefined);
});

void test("a path is no command, wherever its second slash stands", () => {
  assert.equal(slashAt("/usr/bin", 8), undefined);
  assert.equal(slashAt("/usr/bin", 4), undefined);
  assert.equal(slashAt("/usr\\bin", 4), undefined);
});

void test("after other words a slash begins a command of any line, and up to the caret alone", () => {
  assert.deepEqual(slashInside("Lead /", 6), { query: "", start: 5, end: 6 });
  assert.deepEqual(slashInside("Lead\n/mo with maps", 8), { query: "mo", start: 5, end: 8 });
  assert.equal(slashInside("Lead with maps", 4), undefined);
  // The box's first word is slashAt's.
  assert.equal(slashInside("  /mo", 5), undefined);
  assert.equal(slashInside("and/or", 4), undefined);
  assert.equal(slashInside("Read /usr/bin", 9), undefined);
  assert.equal(slashInside("Read /usr/bin", 13), undefined);
});

const month = (text: string) => {
  const slash = slashInside(text, text.length);
  assert.ok(slash, text);
  return maybeMonth(text, slash);
};

void test("a slash after an amount may name its unit until the word can be no month", () => {
  const amounts = ["6,000", "6k", "50 €", "6,000 SAR", "6,000 US dollars", "٦٠٠٠ ريال"];
  for (const amount of amounts)
    for (const word of ["", "m", "mo"])
      assert.equal(month(`I ask ${amount} /${word}`), true, amount);
  assert.equal(month("I ask 6,000 SAR /mod"), false);
  // Another line, or an amount further back, is of no unit.
  assert.equal(month("I can start in 2027\n/mo"), false);
  assert.equal(month("Use GPT 5 for all of it /mo"), false);
});

const taken = (text: string, caret: number) => {
  const slash = slashAt(text, caret);
  assert.ok(slash);
  return withoutSlash(text, slash);
};

void test("the pick takes its own word out of the box and leaves the rest", () => {
  assert.equal(taken("/", 1), "");
  assert.equal(taken("/Lead with maps", 1), "Lead with maps");
  assert.equal(taken("/clear Lead", 6), "Lead");
});

void test("the pick takes nothing past the caret, though the draft goes on as the command's name", () => {
  const draft = "Clearly label the salary as annual.";
  assert.equal(taken(`/${draft}`, 1), draft);
  assert.equal(taken(`/${draft}`, 3), draft.slice(2));
  assert.equal(taken("/clear the salary field", 1), "clear the salary field");
});

void test("a command is found by the start of its name alone, as Enter picks what is found", () => {
  const commands = [{ name: "clear" }, { name: "example" }] as const;
  const names = (query: string) => offered(commands, query).map(({ name }) => name);
  assert.deepEqual(names(""), ["clear", "example"]);
  assert.deepEqual(names("CL"), ["clear"]);
  assert.deepEqual(names("cv"), []);
  assert.deepEqual(names("ear"), []);
});

void test("the arrows move the highlight round the list, and a shorter list keeps it inside", () => {
  assert.equal(highlighted(0, "down", 3), 1);
  assert.equal(highlighted(2, "down", 3), 0);
  assert.equal(highlighted(0, "up", 3), 2);
  assert.equal(highlighted(0, "down", 1), 0);
});

const does = (key: string, more?: Partial<MenuKeyPress>) => menuKey(press(key, more), 1);

void test("the menu takes the arrows, Enter, Tab and Escape, and leaves every other key", () => {
  assert.equal(does("ArrowDown"), "down");
  assert.equal(does("ArrowUp"), "up");
  assert.equal(does("Enter"), "pick");
  assert.equal(does("Tab"), "pick");
  assert.equal(does("Escape"), "close");
  assert.equal(does("a"), undefined);
  assert.equal(does("Tab", { shiftKey: true }), undefined);
  assert.equal(does("Enter", { shiftKey: true }), undefined);
  assert.equal(does("Enter", { metaKey: true }), undefined);
  assert.equal(does("ArrowDown", { altKey: true }), undefined);
});

void test("a list with no command leaves Enter, Tab and the arrows to the box, and Escape closes it", () => {
  assert.equal(menuKey(press("Enter"), 0), undefined);
  assert.equal(menuKey(press("Tab"), 0), undefined);
  assert.equal(menuKey(press("ArrowDown"), 0), undefined);
  assert.equal(menuKey(press("Escape"), 0), "close");
});

const holds = (key: string, count: number, more?: Partial<MenuKeyPress>) =>
  menuKey(press(key, more), count, true);

void test("a menu that holds Enter lets no Enter through, found or not and with any key held", () => {
  assert.equal(holds("Enter", 0), "hold");
  // Where Cmd or Ctrl sends, with Shift for the other way, those would send too.
  for (const more of [{ metaKey: true }, { ctrlKey: true }, { metaKey: true, shiftKey: true }])
    for (const count of [0, 1]) assert.equal(holds("Enter", count, more), "hold");
  assert.equal(holds("Enter", 1), "pick");
  // Shift writes a line, an input method keeps its word, and Tab still leaves an empty list.
  assert.equal(holds("Enter", 0, { shiftKey: true }), undefined);
  assert.equal(holds("Enter", 0, { isComposing: true }), undefined);
  assert.equal(holds("Tab", 0), undefined);
  assert.equal(holds("Escape", 0), "close");
});

void test("an input method keeps its own keys while it composes a word", () => {
  assert.equal(menuKey(press("Enter", { isComposing: true }), 1), undefined);
  assert.equal(menuKey(press("Escape", { keyCode: 229 }), 1), undefined);
});

void test("the name alone in the box is the command, in any case and with space around it", () => {
  assert.equal(isCommand("/clear", "clear"), true);
  assert.equal(isCommand(" /Clear \n", "clear"), true);
  assert.equal(isCommand("/clear the salary field", "clear"), false);
  assert.equal(isCommand("clear", "clear"), false);
});

void test("/side and /btw at the box's start open the side chat with the words after them", () => {
  assert.equal(sideQuestion("/side"), "");
  assert.equal(sideQuestion("  /BTW  "), "");
  assert.equal(sideQuestion("/side What does the job pay?"), "What does the job pay?");
  assert.equal(
    sideQuestion("/btw\nWhat does it pay?\nIs it remote?"),
    "What does it pay?\nIs it remote?",
  );
  // A /btw written twice on one line counts once, and after /side it may be a path.
  assert.equal(sideQuestion("/btw /btw Is it remote?"), "Is it remote?");
  assert.equal(sideQuestion("/side /btw"), "/btw");
  assert.equal(sideQuestion("/sidebar"), undefined);
  assert.equal(sideQuestion("/btw/maps"), undefined);
  assert.equal(sideQuestion("Ask /side now"), undefined);
});
