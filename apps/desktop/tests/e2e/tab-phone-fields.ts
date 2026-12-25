// What phone-seat.e2e.ts asks of the page's fields: whether one kept what the phone typed as it was,
// and whether it is a password's.
import type { WebContents } from "electron";
import type { Watcher } from "./tab-phone-watcher.ts";
import { inPage } from "./tab-press.ts";

const NAME = 'document.querySelector("#name")';

/** A tab the phone holds. */
interface Fielded {
  readonly page: WebContents;
  readonly phone: Watcher;
}

/** A field that held `held` before the phone typed `text` at its end, and holds three letters. */
async function fullField({ page, phone }: Fielded, held: string, text: string) {
  await inPage(page, `${NAME}.maxLength = 3; ${NAME}.value = "${held}"; null`);
  return [await phone.keeps(text), await inPage(page, `${NAME}.value`)];
}

/** An email field, which tells nobody where its caret is: before its last letter here. */
async function emailField({ page, phone }: Fielded) {
  await inPage(page, `Object.assign(${NAME}, { type: "email", maxLength: 4, value: "a@b" }); null`);
  await phone.makes({ type: "key", key: "ArrowLeft" });
  await phone.next("field");
  const kept = [await phone.keeps("X"), await phone.keeps("X")];
  const value = await inPage(page, `${NAME}.value`);
  await inPage(page, `${NAME}.type = "text"; null`);
  return [...kept, value];
}

/** The first letter opens another field, which begins with it and takes the rest. */
const LEADS_ON = `${NAME}.oninput = () => { const one = document.createElement("input"); one.value = "M"; document.body.append(one); one.focus(); }; null`;

/** What the phone hears of a field that keeps its text, of one that cuts it, and of a password. */
export async function fieldsIn(tab: Fielded) {
  const { page, phone } = tab;
  await phone.taps(NAME);
  await phone.next("field");
  const kept = [await phone.keeps("Noor "), await phone.keeps("\u0635\u0628\u0627\u062d")];
  await inPage(page, `${NAME}.maxLength = 11; null`);
  kept.push(await phone.keeps("Haddad"));
  const value = await inPage(page, `${NAME}.value`);
  const full = [await fullField(tab, "Ada", "Ada"), await fullField(tab, "aa", "aa")];
  await inPage(page, `${NAME}.maxLength = 20; null`);
  const twice = await phone.keeps("aaa");
  // A field of one line takes no line end.
  const lineEnds = [await phone.keeps("ab\n"), await phone.keeps("\n")];
  const email = await emailField(tab);
  // The page writes what it gets in its own way.
  await inPage(
    page,
    `${NAME}.value = ""; ${NAME}.oninput = ({ target }) => (target.value = target.value.toUpperCase()); null`,
  );
  kept.push(await phone.keeps("mira"));
  await inPage(page, LEADS_ON);
  const elsewhere = await phone.keeps("Mira");
  await inPage(page, `${NAME}.type = "password"; null`);
  await phone.taps(NAME);
  const { takesText, password } = await phone.next("field");
  return {
    kept,
    value,
    full,
    twice,
    lineEnds,
    email,
    elsewhere,
    password: [takesText, password],
  };
}
