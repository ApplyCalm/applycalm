// The words that only tell a person to fill a field in, as "write", "fill in" and "here" do: what
// "Enter the number" asks for is a number (ARCHITECTURE §4.4). Only the search for the heading over
// a field (part-kind.ts) and the words in a document's own box (sensitive.ts) read a name without
// them, so they take fields from the agent and give it none. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { fold } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { ASKS, RUN_ASKS } from "./mention-words.ts";
import { numbersOf } from "./number-forms.ts";
import { inTables, onlyOf } from "./phrases.ts";

// A line for each language, each word by itself, beside those of the language tables and of
// mention-words.ts. Left out is one that may say which number or date is meant, as Turkish "giriş"
// (entry) and "out" do, or that names a part of an ID once its accents go, as Vietnamese "đây" does.
export const FILLS = [
  "kindly, insert, input, put, mention, in, here, below, this, field, us, its, a",
  "ادخلي, ادخلوا, اكتبي, اكتبوا, املئي, املاوا, عبئ, ضع, ضعي, اذكر, اذكري, زودنا, قم, قومي, بادخال, بكتابه, بتعبئه, حددي, يجب, هنا, ادناه, في, هذا, الحقل, الخانه, الخاص, الخاصه, بك",
  "bura, buraya, burada, aşağıda, doldurun, göstərin, öz, bu, xanaya, xahiş, olunur",
  "এখানে, নিচে, নীচে, এই, ঘরে, পূরণ, প্রদান, করুন, দয়া, তোমার, নিজের",
  "тук, долу, в, полето, това, въведи, напиши, впиши, посочи, попълни, дайте, молим, си, своя, своето, вашия, твоя, твоето",
  "ovdje, ovde, dolje, dole, ispod, u, polje, ovo, unesi, upiši, napiši, navedi, ispuni, popuni, unijeti, uneti, upisati, molim, vas, svoj, svoju, svoje, vašu, tvoju, tvoje",
  "sem, zde, tu, níže, nižšie, pole, toto, zadej, zadaj, napiš, napíš, vyplň, uveď, doplň, vepište, vpíšte, vložte, zadat, zadať, napsat, napísať, vyplnit, vyplniť, prosíme, své, svůj, svoje, svoj, tvoje",
  "her, nedenfor, i, feltet, dette, inn, angi, opgiv, oppge, noter, tast, utfyll, skrive, udfylde, fylle, venlig, gerne, ditt, dit, mit, mitt",
  "här, nedan, i, fältet, detta, in, fylla, skriva, skrivs, notera, uppge, mata, vänlig, tack, mitt",
  "hier, hieronder, dit, veld, typ, typen, schrijf, schrijven, invullen, vullen, invoeren, geven, opgeven, te, gelieve, graag, alsjeblieft, svp, eigen, mijn",
  "siia, siin, alla, allpool, see, sisestada, kirjutada, täita, märgi, lisa, lisage, esitage, andke, palume, enda, minu",
  "tähän, tänne, alle, alla, syöttäkää, kirjoittakaa, täyttäkää, antakaa, lisää, lisätkää, merkitse, pyydämme, omasi, kenttään",
  "ici, dessous, ci, dans, ce, champ, écrire, écrivez, écris, inscrire, inscrivez, entrer, tapez, taper, saisis, noter, notez, mettre, mettez, donner, donnez, préciser, précisez, merci, svp, s'il, vous, plaît, ton, ta, mon, ma, un, une",
  "hier, unten, in, im, dieses, feld, schreiben, schreibe, schreib, trage, trag, gib, tippen, tippe, fülle, notieren, nenne, uns, mitteilen, dem, deinen, deiner, meine",
  "εδώ, παρακάτω, στο, πεδίο, αυτό, να, πληκτρολογήστε, γράψε, δώσε, βάλτε, καταχωρίστε, καταχωρήστε, σημειώστε, παρακαλούμε, μου",
  "כאן, למטה, בשדה, זה, לכתוב, כתוב, כתבי, כתבו, להקליד, הקלידי, הזיני, מלאי, לרשום, רשמי, רשמו, לציין, ציינו, בבקשה",
  "यहाँ, यहां, नीचे, इस, में, लिखिए, लिखो, भरिए, भरो, दीजिए, दें, डालें, डालिए, प्रविष्ट, टाइप, कीजिए, प्रदान",
  "ide, itt, alább, lent, ebbe, mezőbe, írd, írjon, írni, beírni, gépelje, töltsd, tüntesse, szíveskedjen, saját, kérem",
  "di, sini, bawah, ini, kolom, tuliskan, ketik, ketikkan, taip, taipkan, isikan, cantumkan, beri, tolong, harap, kamu, saya",
  "qui, sotto, nel, campo, questo, scrivere, scriva, digita, digitare, digiti, inserite, compilate, immetti, immettere, immetta, fornisca, riporta, riportare, riporti, si, prega, prego, cortesemente, vostro, vostra, proprio, mio, mia, un, una, lo",
  "šeit, zemāk, šajā, laukā, ierakstīt, ieraksti, ievadīt, rakstiet, uzrakstiet, norādi, norādīt, aizpildi, lūdzam, tavu",
  "čia, žemiau, šiame, lauke, parašyti, parašykite, rašykite, įvesti, įvesk, įrašyti, įrašyk, nurodyti, nurodyk, pateikite, užpildyti, prašom, tavo",
  "اینجا, پایین, زیر, در, این, کادر, بنویس, کن, نمایید, فرمایید, بفرمایید, پر, درج, ذکر, خودتان, خودت",
  "tu, tutaj, poniżej, niżej, w, tym, pole, polu, napisz, napisać, wprowadź, wprowadzić, wstaw, uzupełnić, wypełnić, prosimy, o, swojego, swoją, twojego, państwa",
  "aqui, abaixo, neste, campo, escrever, escreve, digitar, inserir, insere, coloque, colocar, coloca, fornecer, indicar, indica, informar, preencher, preenche, introduzir, introduz, um, uma, meu, minha",
  "aici, jos, în, acest, câmp, scrie, scrieți, completează, tastați, tastează, furnizează, indică, precizați, menționați, treceți, rog, te, meu",
  "здесь, ниже, сюда, в, поле, это, введи, впиши, напиши, укажи, заполни, запишите, наберите, написать, ввести, указать, вписать, заполнить, предоставьте, сообщите, просим, свой, свою, свои, твой, мой",
  "овде, доле, испод, у, поље, ово, унеси, упиши, напиши, напишите, наведи, попуни, испуните, унети, уписати, молим, вас, свој, своју, своје, твој",
  "aquí, abajo, debajo, en, este, campo, escribir, ponga, pon, poner, ingresar, introducir, indicar, indica, rellenar, rellena, completar, completa, digite, digita, teclee, anote, anota, proporciona, sírvase, se, ruega, un, una, mi",
  "buraya, burada, aşağıya, aşağıda, bu, alana, kutuya, yaz, gir, doldur, belirt, yazmanız, girmeniz, tuşlayın, ekleyin, rica, ederiz, kendi, senin",
  "тут, нижче, сюди, в, у, поле, це, введи, впиши, напиши, вкажи, заповни, внесіть, запишіть, написати, ввести, вказати, заповнити, надайте, просимо, прошу, свій, свою, своє, свої, твій, мій",
  "یہاں, نیچے, اس, میں, خانے, لکھیے, لکھو, دیں, کیجیے, کیجئے, پر, بھریں, ڈالیں, ٹائپ, برائے, مہربانی",
  "vào, dưới, ô, này, hãy, gõ, xin, mời, tại, ở, mình, tôi",
];
// The same in the languages that put no spaces between words.
export const RUN_FILLS = [
  "在此处, 在此處, 在此, 在这里, 在這裡, 此处, 此處, 这里, 這裡, 下方, 您的, 你的",
  "ここに, こちらに, 下に, 下記に, この欄に, 欄に, を入力, を記入, をご記入, を書いて, をお書き, してください, ご自身の, 自分の",
  "여기에, 여기, 아래에, 아래, 이칸에, 을작성, 를작성, 을기재, 를기재, 을기입, 를기입, 을적어, 를적어, 을써, 를써, 을입력, 를입력, 해주세요, 본인의, 당신의",
  "ที่นี่, ตรงนี้, ด้านล่าง, ในช่องนี้, ช่องนี้, พิมพ์, เขียน, ของฉัน, ค่ะ, ครับ",
];

const phrases = (lists: readonly string[], unspaced: boolean) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));
/** Every such word, but for those of the language tables. */
export const FILLING = [
  ...phrases([...ASKS, ...FILLS], false),
  ...phrases([...RUN_ASKS, ...RUN_FILLS], true),
];

// "Out" belongs to the verb here, and after "date" it would say which one.
const FILL_OUT = /\b(fill|fyll) (?:out|ut)\b/giu;
// The country's two words read "write" and "year" in its language once their accents go.
const VIET_NAM = /\bvi[eệ]t\s+nam\b/giu;
/** `name` folded, as it is read without these words. */
export const foldAsked = (name: string) =>
  fold(name.normalize("NFC").replaceAll(FILL_OUT, "$1").replaceAll(VIET_NAM, "Vietnam"));

// English and Arabic have no table, so their words for a document's number stand here.
export const NUMBERS = [
  ...phrases(["number, num, licence number, license number, permit number, card number"], false),
  ...phrases(["licence nr, license nr, permit nr, card nr, رقم, الرقم, رقمك"], false),
  ...LANGUAGES.flatMap(numbersOf),
];
// More words than such a name has in any of the languages.
export const MOST_WORDS = 9;
const isOnlyNumbers = onlyOf(
  NUMBERS,
  [
    ...phrases(["please, enter, type, provide, your, my, the, document"], false),
    ...inTables(LANGUAGES, ({ asking }) => asking),
    ...FILLING,
  ],
  MOST_WORDS,
);
/** Whether `name` names a number and nothing more, in any words that ask for it. */
export const asksANumber = (name: string): boolean => isOnlyNumbers(foldAsked(name));
