// A Latin "i" in a Cyrillic word of a field reads as the letter that looks the same wherever the
// field's words are read: its own name, the words beside it and the headings over its group
// (ARCHITECTURE §4.4). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { withCyrillicI } from "../src/guard/cyrillic-i.ts";
import { isPersonsField } from "../src/guard/odd.ts";

/** The names of the fields and lists of `read` that only the person fills, in their own letters. */
const theirsIn = (read: string): string[] =>
  [...elementsOf(read).values()]
    .filter(({ role }) => ["textbox", "combobox"].includes(role))
    .filter(isPersonsField)
    .map(({ name }) => withCyrillicI(name));

let refs = 0;
const ref = () => `[ref=e${(refs += 1)}]`;
const line = (words: string) => `  - paragraph ${ref()}: ${words}`;
const heading = (words: string) => `  - heading "${words}" [level=2] ${ref()}`;
/** A label and its field. */
const row = (name: string, role = "textbox"): string[] => [
  `  - generic ${ref()}:`,
  `    - generic ${ref()}: ${name}`,
  `    - ${role} "${name}" ${ref()}`,
];
const formOf = (...lines: readonly string[]) => ["- generic [ref=f1]:", ...lines].join("\n");

void test("a part of a document is the person's under its heading, whichever i it is written with", () => {
  for (const head of [heading("Паспорт"), line("Паспорт"), heading("Закордонний паспорт")]) {
    const read = formOf(
      head,
      ...row("Серiя"),
      ...row("Номер"),
      ...row("Дата видачi"),
      ...row("Термiн дiї"),
      ...row("Дiйсний до"),
    );
    assert.deepEqual(theirsIn(read), ["Серія", "Номер", "Дата видачі", "Термін дії", "Дійсний до"]);
  }
});

void test("a part of a date after a birth date is the person's, whichever i it is written with", () => {
  const read = formOf(
    ...row("Дата народження"),
    `  - combobox "Мiсяць" ${ref()}`,
    `  - textbox "Мiсяць" ${ref()}`,
  );
  assert.deepEqual(theirsIn(read), ["Дата народження", "Місяць", "Місяць"]);
  // The words before the field say its part, and the field has no name.
  const told = formOf(...row("Дата народження"), line("Мiсяць"), `  - textbox ${ref()}`);
  assert.deepEqual(theirsIn(told), ["Дата народження", ""]);
});

void test("a heading with a Latin i holds what the same heading holds with its own letter", () => {
  for (const words of ["Паспортнi данi", "Посвiдчення особи", "Посвiдчення водiя"])
    for (const head of [heading(words), line(words)]) {
      const read = formOf(head, ...row("Номер"), ...row("Дата видачi"));
      assert.deepEqual(theirsIn(read), ["Номер", "Дата видачі"], words);
      assert.deepEqual(theirsIn(withCyrillicI(read)), ["Номер", "Дата видачі"], words);
    }
});

void test("a heading holds the parts under it, whichever letter the Latin i of either stands for", () => {
  const under: readonly (readonly [string, string])[] = [
    ["Удостоверенiе лiчности", "Номер"],
    ["Водiтельское удостоверенiе", "Номер"],
    ["Удостоверенiе лiчности", "Термiн дiї"],
    ["Посвiдчення особи", "Дата выдачi"],
    ["Паспорт", "Дата вiдачi"],
  ];
  for (const [words, part] of under)
    for (const drawn of [heading, line]) {
      const read = formOf(drawn(words), ...row(part), ...row("Город"));
      assert.deepEqual(theirsIn(read), [withCyrillicI(part)], `${words}: ${part}`);
    }
});

void test("a part or a hint after a birth date is the person's, whichever letter its Latin i stands for", () => {
  const after: readonly (readonly [string, string])[] = [
    ["Дата на раждане", "Годiна"],
    ["Дата рождения", "Чiсло"],
    ["Дата рождения", "Введiте здесь"],
    ["Датум рођења", "Изаберiте"],
  ];
  for (const [birth, name] of after) {
    const read = formOf(...row(birth), `  - textbox "${name}" ${ref()}`);
    assert.deepEqual(theirsIn(read), [birth, withCyrillicI(name)], name);
  }
  const lists = [1, 2, 3].map(() => `    - combobox "Iзберете" ${ref()}`);
  const block = formOf(line("Дата на раждане"), `  - generic ${ref()}:`, ...lists);
  assert.equal(theirsIn(block).length, 3);
});

void test("a line that ends or only mentions an ID leaves an ordinary date to the agent", () => {
  const ended = formOf(line("Паспорт"), ...row("Номер"), line("Досвiд"), ...row("Дата"));
  assert.deepEqual(theirsIn(ended), ["Номер"]);
  const mentioned = formOf(line("Вкажiть прiзвище згiдно з паспортом"), ...row("Дата"));
  assert.deepEqual(theirsIn(mentioned), []);
});

void test("a list after a birth date asks what its first option does, whichever i the date is written with", () => {
  for (const birth of ["Дата рождения", "Дата рожденiя", "Дата народження", "Мiсяць народження"]) {
    const list = [`  - combobox ${ref()}:`, `    - option "Выберите страну" [selected]`];
    const read = formOf(...row(birth), ...list, `    - option "Оман"`);
    const seen = [...elementsOf(read).values()].filter(({ role }) => role === "combobox");
    assert.deepEqual(
      seen.map(({ own }) => own?.asks),
      ["страну"],
      birth,
    );
  }
});

void test("a page asks the person for the same fields in either spelling", () => {
  const heads = ["Паспорт", "Паспортнi данi", "Посвiдчення особи", "Досвiд роботи", "Освiта", ""];
  const names = ["Серiя", "Мiсяць", "Дата видачi", "Ким виданий", "Номер", "Прiзвище", "Iм'я"];
  for (const head of heads)
    for (const name of names)
      for (const role of ["textbox", "combobox"]) {
        const read = formOf(...(head === "" ? [] : [heading(head)]), ...row(name, role));
        assert.deepEqual(theirsIn(read), theirsIn(withCyrillicI(read)), `${head}: ${name}`);
      }
});

void test("the words an ordinary field is asked with stay the agent's", () => {
  const read = formOf(
    heading("Паспорт"),
    ...row("Номер"),
    heading("Досвiд роботи"),
    ...row("Назва компанiї"),
    ...row("Мiсяць"),
  );
  assert.deepEqual(theirsIn(read), ["Номер"]);
});
