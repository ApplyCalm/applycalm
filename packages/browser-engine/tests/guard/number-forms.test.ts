// A private number whose label writes the word for a number short, as "Nº" and "Kontonr." do, or
// apart from the account it is of (ARCHITECTURE §4.4). The words are in the languages' tables.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { type LanguageWords, phrasesOf } from "../../src/guard/languages/shape.ts";
import { withNumberForms } from "../../src/guard/number-forms.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

const asks = (name: string, role = "textbox", groups: readonly string[] = []): boolean =>
  isSensitive({ name, role, groups: [...groups] });

/** Labels of an account's, a card's or a document's number, with what they mean in English. */
const PRIVATE: Readonly<Record<string, string>> = {
  "Spanish account number":
    "Nº de cuenta | N.º de cuenta | No. de cuenta | Nro. de cuenta | № cuenta | Nº Cta.",
  "Spanish card number": "Nº de tarjeta | Núm. de su tarjeta | No. tarjeta",
  "Spanish passport number": "No. de pasaporte | No de pasaporte | No. pasaporte",
  "Spanish identity number": "Nº de identidad | Nº de identificación | Nº de documento",
  "Portuguese account or card number": "Nº da conta | N.º da sua conta | N.º do cartão | Conta nº",
  "French account number": "N° de compte | N° de votre compte | No de compte | No. de compte",
  "French card number": "N° de carte | N° de la carte",
  "French tax or insurance number": "N° fiscal | N° national | N° AVS",
  "Italian account or card number": "N° conto | N. conto | N. del conto | N° carta | N. carta",
  "Italian passport or ID card number": "N. passaporto | N° passaporto | N. carta d'identità",
  "German account number": "Kontonr. | Konto-Nr. | Nummer des Kontos | Konto Nr.",
  "German card, passport or tax number":
    "Karten-Nr. | Kartennr. | Passnr. | Reisepass-Nr. | Steuer-Nr.",
  "German insurance number": "Sozialversicherungsnr. | Rentenversicherungs-Nr.",
  "Dutch account or card number":
    "Rekeningnr. | Rek. nr. | Rekening nr. | Nr. van uw rekening | Kaartnr.",
  "Dutch citizen's or tax number": "Burgerservicenr. | Belastingnr.",
  "Danish and Norwegian account or card number": "Kontonr. | Kortnr. | Kort-nr. | Nummer på kortet",
  "Swedish card or passport number": "Kortnr | Passnr. | Kontots nr",
  "Finnish account number": "Tilinro | Tilin nro | Tili nro",
  "Finnish card or passport number": "Korttinro | Passin nro",
  "Polish account or card number": "Nr rachunku | Nr. rachunku | Nr karty | Nr twojego konta",
  "Czech account or card number": "č. účtu | Č. účtu | Čís. karty | Účet č.",
  "Slovak account or card number": "č. účtu | Č. karty",
  "Croatian and Serbian account or card number":
    "Br. računa | Br. kartice | Бр. рачуна | Račun br.",
  "Romanian account or card number": "Nr. cont | Nr. contului | Nr. card",
  "Hungarian account number": "Számla sz. | Számlasz.",
  "Russian account or card number": "№ счета | № счёта | № карты | Счёт №",
  "Ukrainian account or card number": "№ рахунку | № картки",
  "Bulgarian account or card number": "№ сметка | № на сметката | № на карта",
  "Greek account or card number": "Αρ. λογαριασμού | Αρ. κάρτας | Αριθμ. λογαριασμού",
  "Turkish account or card number": "Hesabınızın numarası | Kartınızın numarası",
  "Indonesian and Malay account or card number": "No. rekening | No. kartu | No. akaun | No. kad",
  "Vietnamese account number": "Số TK | STK",
  "Japanese account or card number": "口座の番号 | カードの番号 | 口座№",
  "Chinese account number": "账户号码 | 账户的号码",
  "Korean account or card number": "계좌 번호 | 카드의 번호",
  "Thai account number": "หมายเลขบัญชี",
  "Hindi account or card number": "खाते का नंबर | खाता नं. | कार्ड का नंबर",
  "Bengali account or card number": "অ্যাকাউন্টের নম্বর | অ্যাকাউন্ট নং | কার্ডের নম্বর",
  "Urdu account or card number": "اکاؤنٹ کا نمبر | کارڈ کا نمبر",
  "Persian card number": "شماره کارت | شماره ی کارت",
  "Hebrew account or card number": "מס' חשבון | מס' כרטיס",
};

for (const [meaning, labels] of Object.entries(PRIVATE))
  void test(`${meaning}: a field with its short or parted label is the person's`, () => {
    for (const label of labels.split(" | ")) assert.equal(asks(label), true, label);
  });

void test("a number that is no account's, card's or document's is the agent's to fill", () => {
  const labels =
    "Nº de teléfono | Nº de empleados | N° de téléphone | N° de rue | No. of employees | Telefon-Nr. | Tel. nr | № телефона | Č. p. | Hausnr. | Hausnummer | Nr. domu | Nr domu | Br. telefona | Αρ. τηλεφώνου | Nº de colegiado | ¿Cuenta con nº de colegiado? | Número de clientes gestionados | Referenznr. | Stellen-Nr. | Postnr. | Mobilnr. | Kundennr. | Puhelinnro | Házszám | 5 Stk.";
  for (const label of labels.split(" | ")) assert.equal(asks(label), false, label);
});

void test("an account or a card with no number beside it is no private field", () => {
  const labels =
    "Compte LinkedIn | GitHub-Konto | Cuenta de GitHub | Conto LinkedIn | Conta do GitHub | Konto na LinkedIn | Carte de visite | Kort beskrivelse | Kort beskrivning | À compter du | LinkedIn hesabı";
  for (const label of labels.split(" | ")) assert.equal(asks(label), false, label);
});

void test("the answer no is no number, beside a document or an account too", () => {
  const groups = ["¿Tiene pasaporte?", "¿Tiene carnet de conducir?", "¿Tiene cuenta en GitHub?"];
  for (const group of groups)
    for (const name of ["No", "No.", "NO"]) assert.equal(asks(name, "radio", [group]), false, name);
  for (const name of ["No tengo pasaporte", "No. No tengo carnet de conducir", "No, sin cuenta"])
    assert.equal(asks(name, "radio"), false, name);
});

void test("a number under an account's or a card's group is the person's", () => {
  for (const [name, group] of [
    ["Número", "Cuenta"],
    ["Nº", "Tarjeta"],
    ["Nummer", "Konto"],
    ["Nr", "Karta"],
  ] as const)
    assert.equal(asks(name, "textbox", [group]), true, `${name} < ${group}`);
});

void test("every table's account and card words count beside each of its words for a number", () => {
  for (const { accounts, language, numbers } of LANGUAGES)
    for (const account of phrasesOf(accounts))
      for (const number of phrasesOf(numbers)) {
        const label = `${number} ${account}`.replaceAll("*", "");
        assert.equal(asks(label), true, `${language}: ${label}`);
      }
});

const table = (personal: string, numbers: string, unspaced?: true): LanguageWords => ({
  language: "Test",
  personal: [personal],
  documents: "",
  accounts: "",
  numbers,
  asking: "",
  next: "",
  saves: "",
  before: "",
  parts: "",
  things: "",
  sends: "",
  refuses: "",
  files: "",
  applications: "",
  and: "",
  ...(unspaced === undefined ? {} : { unspaced }),
});
const formsOf = (words: LanguageWords) => withNumberForms(words).map(({ text }) => text);

void test("a phrase that holds a table's word for a number is read with each of its other ones", () => {
  assert.deepEqual(formsOf(table("clave, número de cuenta", "número, nro")), [
    "clave",
    "número de cuenta",
    "nro de cuenta",
    "nr de cuenta",
  ]);
  assert.deepEqual(formsOf(table("kontonummer*, d nummer", "nummer*")), [
    "kontonummer*",
    "kontonr",
    "konto nr",
    "d nummer",
    "d nr",
  ]);
  assert.deepEqual(formsOf(table("口座番号", "番号", true)), ["口座番号"]);
});
