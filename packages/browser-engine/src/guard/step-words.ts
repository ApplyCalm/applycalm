// Reads a button's name in every language that has a table (languages/): whether it goes a step on,
// and whether it sends (ARCHITECTURE §4.4). English and Arabic are in steps.ts and sends.ts.
import { fold, type Folded, foldedWords } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import {
  endOf,
  finderOf,
  followedOf,
  inTables,
  isWhole,
  madeOf,
  onlyOf,
  startOf,
} from "./phrases.ts";
import { UNSPACED } from "./private-words.ts";

const SENDS = inTables(LANGUAGES, ({ sends }) => sends);
const SAVES = inTables(LANGUAGES, ({ saves }) => saves);
const LEADING = inTables(LANGUAGES, ({ before, and }) => `${before}, ${and}`);
const BEFORE = [...SAVES, ...LEADING];
const NEXT = inTables(LANGUAGES, ({ next }) => next);
const JOINING = inTables(LANGUAGES, ({ and }) => and);

const holdsSending = finderOf(SENDS.filter((phrase) => !isWhole(phrase)));
// English words that stand beside another language's command, as in "申请 Now".
const BESIDE_IT = "now job application form cv resume"
  .split(" ")
  .flatMap((text) => [true, false].map((unspaced) => ({ text, unspaced })));
const isSending = onlyOf(SENDS.filter(isWhole), BESIDE_IT);
const holdsRefused = finderOf(
  inTables(LANGUAGES, ({ refuses, files, applications }) =>
    [refuses, files, applications].join(","),
  ),
);
// Words of `refuses` that name a thing in a heading: an account, what is with or without another
// thing, and what someone likes best.
const ACCOUNTS = phrasesOf(
  `hesab*, অ্যাকাউন্ট, акаунт, профил, 账户, 帳戶, 账号, 帳號, račun, účet, účtu, konto, account, konto*,
  tili, compte, benutzerkonto, λογαριασμό, λογαριασμού, λογαριασμός, חשבון, खाता, खाते, fiók*, akun,
  アカウント, 계정, kontu, paskyr*, akaun, حساب, konta, conta, cont, contul, аккаунт*, учетную запись,
  налог, nalog, cuenta, บัญชี, hesap*, обліковий запис, اکاؤنٹ, tài khoản`,
);
const THINGS = new Set([
  ...ACCOUNTS,
  ...phrasesOf(
    `ilə, olmadan, দিয়ে, ছাড়া, с, без, putem, bez, přes, med, uden, met, zonder, ilma, ilman, avec, sans,
    mit, ohne, με, χωρίς, עם, באמצעות, ללא, के साथ, के बिना, nélkül, dengan, tanpa, con, senza, なしで, 없이,
    ar, su, be, uten, با, بدون, z, com, sem, cu, fără, через, преко, preko, cez, sin, utan, ด้วย, โดยไม่, ile,
    з, کے ساتھ, کے بغیر, với, bằng, không cần`,
  ),
  ...phrasesOf(
    `sevimli*, পছন্দের, любими, 收藏, favorit*, oblíben*, favoritter, favorieten, lemmikutesse, suosikkeihin,
    favoris, favoriten, merkliste, αγαπημένα, למועדפים, पसंदीदा, kedvenc*, preferiti, お気に入り, 즐겨찾기,
    izlasei, mėgstam*, kegemaran, علاقه مندی ها, ulubionych, favoritos, favorite, избранное, омиљен*,
    omiljen*, obľúben*, favoriter, รายการโปรด, favori*, обраного, پسندیدہ, yêu thích`,
  ),
]);
// Beside an account, these make one.
const MAKES = phrasesOf(
  `yarat*, তৈরি, създай, създайте, създаване, 创建, 創建, 建立, 新建, kreiraj, napravi, otvori, vytvořit,
  založit, opret, aanmaken, maak, loo, luo, créer, créez, création, erstellen, anlegen, eröffnen,
  δημιουργία, δημιουργήστε, צור, צרו, יצירת, बनाएं, बनाएँ, létrehoz*, buat, crea, creare, 作成, 開設, 만들기, 생성,
  izveidot, izveido, sukurti, cipta, opprett, ایجاد, ساخت, utwórz, załóż, criar, crie, creează, creați,
  создать, создайте, создание, направи, креирај, отвори, vytvoriť, založiť, crear, crea, skapa, สร้าง,
  oluştur*, створити, створіть, بنائیں, tạo`,
).map((text) => ({ text, unspaced: UNSPACED.test(text) }));
const isCommand = (phrase: string): boolean => !THINGS.has(phrase);
const holdsCommand = finderOf([
  ...inTables(LANGUAGES, ({ refuses }) => phrasesOf(refuses).filter(isCommand).join(",")),
  ...SAVES,
]);
const holdsAccount = finderOf(
  inTables(LANGUAGES, ({ refuses }) =>
    phrasesOf(refuses)
      .filter((phrase) => ACCOUNTS.includes(phrase))
      .join(","),
  ),
);
const holdsMaking = finderOf(MAKES);
// A verb that sends in one language beside a file, as in "Gửi tệp", which its table gives apart.
const GIVING = LANGUAGES.filter(({ gives }) => gives !== undefined).flatMap((words) => {
  const [gives, files] = [
    inTables([words], () => words.gives),
    inTables([words], () => words.files),
  ];
  return [followedOf(gives, files, 2), followedOf(files, gives, 2)];
});
const goesOn = startOf(NEXT, BEFORE);
const holdsNext = finderOf(NEXT);
const onlySaves = onlyOf(SAVES, LEADING);
// A name of commands alone, as "Salva e invia", which agrees to nothing in a sentence.
const isOfCommands = madeOf([
  ...SENDS.map((phrase) => ({ ...phrase, text: phrase.text.replace("=", "") })),
  ...NEXT,
  ...BEFORE,
]);

/** What finds a step's name in each language: one that goes on, or adds a part, and says no more. */
const STEPS = LANGUAGES.map((words) => {
  const { next, add = "", addLast = "", saves, before, parts, things, and } = words;
  const listed = (...lists: readonly string[]) => inTables([words], () => lists.join(","));
  const around = [saves, before, parts, and];
  return {
    goes: finderOf(listed(next)),
    isOnlyGoing: madeOf(listed(next, ...around)),
    adds: finderOf(listed(add, addLast)),
    isOnlyAdding: madeOf(listed(add, addLast, things, next, ...around)),
  };
});
const lettersIn = (text: string): readonly string[] =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{M}]+/gu) ?? [];
// The words of a step with "и" or "і", each with its spellings by its folded letters.
const SPELLINGS = new Map<string, Set<string>>();
for (const { next, add = "", addLast = "", saves, before, parts, things, and } of LANGUAGES)
  for (const word of lettersIn([next, add, addLast, saves, before, parts, things, and].join(" "))) {
    if (!/[иі]/u.test(word)) continue;
    const folded = foldedWords(word);
    SPELLINGS.set(folded, (SPELLINGS.get(folded) ?? new Set()).add(word));
  }
/** Whether `name` holds a word that is a step's only as the guard reads "и" and "і" as one. */
const isMisspelt = (name: string): boolean =>
  lettersIn(name).some((word) => SPELLINGS.get(foldedWords(word))?.has(word) === false);
const startsSending = startOf(SENDS, BEFORE);
const endsSending = endOf(SENDS);
const sendsToo = followedOf(JOINING, SENDS, 2);
// A word that sends only as a whole name also sends as the last one joined, as in "と応募".
const endsJoined = endOf(
  LANGUAGES.flatMap((words) => {
    const whole = phrasesOf(words.sends).filter((phrase) => phrase.startsWith("="));
    const joins = phrasesOf(words.and);
    return inTables([words], () =>
      joins.flatMap((join) => whole.map((phrase) => `${join} ${phrase.slice(1)}`)).join(","),
    );
  }),
);

const says = (name: string) => {
  const folded = fold(name);
  return { folded, sending: holdsSending(folded) || isSending(folded) };
};

/** Whether a button named `name` sends, signs in, agrees, pays or names a file or an application, in any table. */
export function isRefused(name: string): boolean {
  const { folded, sending } = says(name);
  return sending || holdsRefused(folded);
}

/**
 * Whether `words` sign in, agree, pay, save or make an account, in any table. They may name an
 * account, a file or an application as a thing, as "Informations du compte" does.
 */
export function commandsTheirs(words: string): boolean {
  const folded = fold(words);
  return holdsCommand(folded) || (holdsAccount(folded) && holdsMaking(folded));
}

/**
 * Whether a button named `name` goes to the next step or adds a part to the form in one language,
 * each of its words one that language's table knows as harmless. One more word may say that it sends.
 */
export function stepsOn(name: string): boolean {
  if (isMisspelt(name)) return false;
  const folded = fold(name);
  return STEPS.some(
    ({ goes, isOnlyGoing, adds, isOnlyAdding }) =>
      (goes(folded) && isOnlyGoing(folded)) || (adds(folded) && isOnlyAdding(folded)),
  );
}

// A box's or an option's name of more words may agree to a sending in a sentence. A verb of two
// words, as Hindi, Bengali and Urdu write "submit", leaves one for what is sent.
const FEW_WORDS = 2;
const FEW_WITH_PARTS = 3;
const OF_FEW = /^[\p{sc=Latin}\p{sc=Cyrillic}\p{P}\s]*$/u;
// As many letters in a language that writes no spaces. A sentence of Japanese's ends in its verb, so
// what ends in a sending may be longer, and so are Thai's words.
const SHORT_RUN = 8;
const LONGER_RUN = 14;

const LATIN = /[\p{sc=Latin}\s]/gu;

/** Whether `name` is a few words, or as short as `run` letters in a language without spaces. */
const isShort = (name: string, run: number): boolean =>
  name.trim().split(/\s+/).length <= (OF_FEW.test(name) ? FEW_WORDS : FEW_WITH_PARTS) &&
  (!UNSPACED.test(name) || name.replaceAll(LATIN, "").length <= run);

/** Whether a short `name` starts or ends with a sending, or is one, or all of it commands one. */
const isShortSending = (name: string, folded: Folded): boolean =>
  (isShort(name, /\p{sc=Thai}/u.test(name) ? LONGER_RUN : SHORT_RUN) && startsSending(folded)) ||
  (isShort(name, LONGER_RUN) && endsSending(folded)) ||
  isSending(folded) ||
  ((holdsSending(folded) || endsJoined(folded)) && isOfCommands(folded));

/** Whether a control of `role` named `name` sends or moves an application on. */
export function sendsOrMoves(name: string, role: string): boolean {
  const { folded, sending } = says(name);
  if (role !== "button") return isShortSending(name, folded);
  if (sending || goesOn(folded) || onlySaves(folded)) return true;
  if (GIVING.some((givesIn) => givesIn(folded))) return true;
  // Turkish and Hindi put what goes on last, as in "Gönderime devam et".
  return holdsNext(folded) && holdsRefused(folded);
}

/** Whether a control that says `words` sends, by itself or after what else it does. */
export function sendsAsWell(words: string): boolean {
  const folded = fold(words);
  if (sendsToo(folded) || endsJoined(folded)) return true;
  if (startsSending(folded) || isSending(folded)) return true;
  return isShort(words, SHORT_RUN) && endsSending(folded);
}
