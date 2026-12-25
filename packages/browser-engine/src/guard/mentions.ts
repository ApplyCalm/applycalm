// Words that mention an ID and head none of its parts: a job's title, a sentence, a line that says
// a name is as in a passport, and the Yes and No of a question (heads.ts; ARCHITECTURE §4.4). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { fold } from "./fold.ts";
import { headsPrivate, isAsking, isBareNumber, isPartOfId } from "./id-parts.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import {
  AS,
  AS_AFTER,
  ASKS,
  BOUNDS,
  DENIES,
  DENIES_WITH_JA,
  DETAILS,
  OWNERS,
  RUN_AS,
  RUN_AS_AFTER,
  RUN_ASKS,
  RUN_BESIDE,
  RUN_BOUNDS,
  RUN_DENIES,
  RUN_DETAILS,
  RUN_ENDINGS,
  RUN_HANDS_IN,
  RUN_JOINS,
  RUN_VISAS,
  RUN_WHO,
} from "./mention-words.ts";
import { finderOf, madeOf, startOf } from "./phrases.ts";
import { UNSPACED } from "./private-words.ts";

// Yes and no in each language, with a bar between them. One of them counts only beside the other of
// its own language, as Portuguese "sim" is a driving licence in Indonesian.
const YES_NO = [
  "yes | no",
  "نعم | لا, كلا",
  "bəli, hə | xeyr, yox",
  "হ্যাঁ | না",
  "да | не, нет",
  "是, 有 | 否, 没有, 沒有, 不是",
  "da | ne, nu",
  "ano, áno | ne, nie",
  "ja | nej, nei, nee, nein, nē",
  "jah | ei",
  "kyllä | ei",
  "oui | non",
  "ναι | όχι",
  "כן | לא",
  "हाँ, हां | नहीं",
  "igen | nem",
  "ya | tidak",
  "sì, si, sí | no",
  "はい, 有 | いいえ, 無",
  "예, 네 | 아니요, 아니오",
  "jā | nē",
  "taip | ne",
  "بله, بلی, آری | خیر, نه",
  "tak | nie",
  "sim | não",
  "ใช่, มี | ไม่ใช่, ไม่, ไม่มี",
  "evet | hayır",
  "так | ні",
  "جی ہاں, ہاں | جی نہیں, نہیں",
  "có | không",
];
const plainOf = (words: string): string =>
  words
    .normalize("NFC")
    .replaceAll(/[^\p{L}\p{M}\p{N}]/gu, "")
    .toLowerCase();
const ANSWERS = YES_NO.map((line) =>
  line.split("|").map((words) => new Set(phrasesOf(words).map(plainOf))),
);

/** Whether `one` and `other` are the Yes and the No of one language, either way round. */
export function answerEachOther(one: string, other: string): boolean {
  const [first, second] = [plainOf(one), plainOf(other)];
  return ANSWERS.some(
    ([yes, no]) =>
      (yes?.has(first) === true && no?.has(second) === true) ||
      (yes?.has(second) === true && no?.has(first) === true),
  );
}

const phrases = (lists: readonly string[], unspaced = false) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));

const startsAs = startOf([...phrases(AS), ...phrases(RUN_AS, true)], []);
const holdsAsAfter = finderOf([...phrases(AS_AFTER), ...phrases(RUN_AS_AFTER, true)]);

const holdsDetails = finderOf([...phrases(DETAILS), ...phrases(RUN_DETAILS, true)]);
const holdsDenial = finderOf([...phrases(DENIES), ...phrases(RUN_DENIES, true)]);
const deniesWithJa = finderOf(phrases(DENIES_WITH_JA));
const holdsAsking = finderOf([...phrases(ASKS), ...phrases(RUN_ASKS, true)]);
const holdsBound = finderOf([...phrases(BOUNDS), ...phrases(RUN_BOUNDS, true)]);

// A shorter word that names a part in one language is an article or a preposition in another.
const FEWEST_LETTERS = 3;
// The most words a part of an ID has, as "place of issue" does.
const PART_WORDS = 3;

// The most letters a part's name has in a language that puts no spaces between words, as
// "หน่วยงานที่ออก" has in Thai. One letter alone is part of too many other words.
const RUN_LETTERS = Array.from({ length: 13 }, (_, at) => at + 2);
// A letter with the marks written on it, which no name starts or ends between.
const LETTER = /\P{M}\p{M}*/gu;
const NO_LETTER = /[^\p{L}\p{M}\p{N}]+/u;

/** Whether `run`, which has no spaces between its words, names a part of an ID somewhere. */
function partIn(run: string): boolean {
  return run.split(NO_LETTER).some((words) => {
    const letters = words.match(LETTER) ?? [];
    return letters.some((_, at) =>
      RUN_LETTERS.some(
        (many) => at + many <= letters.length && isPartOfId(letters.slice(at, at + many).join("")),
      ),
    );
  });
}

/** Whether `words` name something an ID says: its details, or a part of it, as a number or a date. */
function namesAPart(words: string): boolean {
  if (holdsDetails(fold(words))) return true;
  const each = words.split(/[\s,،、;:]+/).filter((word) => word !== "");
  return each.some((first, at) => {
    if (UNSPACED.test(first)) {
      if (partIn(first)) return true;
    } else if (Array.from(first).length < FEWEST_LETTERS) return false;
    const next = each.slice(at, at + PART_WORDS);
    return next.some((_, last) => isPartOfId(next.slice(0, last + 1).join(" ")));
  });
}

const COLON = /[:：]/;
const ANDS = new Set(["and", ...LANGUAGES.flatMap(({ and }) => phrasesOf(and))].map(plainOf));
// Arabic writes its "and" as the first letter of the word after it.
const JOINED_AND = /^و(?=\p{L}{3})/u;

const YESES = new Set(ANSWERS.flatMap(([yes]) => [...(yes ?? [])]));

/**
 * What `words` say between their commas and each "and" of any language, in order. A word that is
 * an "and" in one language and a yes in another ends its piece and stays in it where `isYesToo`
 * tells that it may be the yes.
 */
function piecesOf(words: string, isYesToo = false): string[] {
  const pieces: string[][] = [[]];
  const each = words.split(/\s+|(?<=[,،、;])/).filter((word) => word !== "");
  for (const [at, word] of each.entries()) {
    // Finnish "ja" is a yes in Swedish, and joins nothing at the end or before another "and".
    const next = plainOf(each[at + 1] ?? "");
    const isYes = YESES.has(plainOf(word)) && (next === "" || ANDS.has(next));
    const isAnd = ANDS.has(plainOf(word)) && !isYes;
    if (JOINED_AND.test(word)) pieces.push([]);
    const stays = !isAnd || (isYesToo && YESES.has(plainOf(word)));
    if (stays) pieces.at(-1)?.push(word.replace(JOINED_AND, ""));
    if (isAnd || /[,،、;]$/.test(word)) pieces.push([]);
  }
  return pieces.map((piece) => piece.join(" "));
}

// More letters than a line has that says a name is as in a document.
const LONGEST_LINE = 150;

/**
 * Whether `words` say that something is as in a document, and name neither one before they say so
 * nor what of it. A line that ends in a colon says so of the fields under it.
 */
function saysAsIn(words: string): boolean {
  if (words.length > LONGEST_LINE || COLON.test(words) || holdsDetails(fold(words))) return false;
  if (holdsAsAfter(fold(words))) return !namesAPart(words);
  const each = words.split(/\s+/);
  const at = each.findIndex((_, place) => startsAs(fold(each.slice(place).join(" "))));
  if (at === -1) return false;
  const [before, after] = [each.slice(0, at).join(" "), each.slice(at).join(" ")];
  // Chinese "和" and "与" also join what isn't needed to what is.
  if (headsPrivate(before) || namesAPart(before) || holdsDenial(fold(before))) return false;
  // Where no space tells where the document's name ends, a part may stand anywhere after it.
  return UNSPACED.test(after) ? !namesAPart(after) : !piecesOf(after).slice(1).some(namesAPart);
}

const OWNING = new Set(OWNERS.flatMap(phrasesOf).map(plainOf));

/** Whether `word` beside an ID's name says nothing more, as "number" and "document" do. */
const isSmall = (word: string): boolean =>
  !YESES.has(plainOf(word)) && (isAsking(fold(word)) || namesAPart(word));

/** Whether `words`, which name an ID, do no more, as "your passport" does. */
function isOnlyNamed(words: string): boolean {
  const each = words.trim().split(/\s+/);
  const names = (from: number, to: number) => headsPrivate(each.slice(from, to).join(" "));
  const first = each.findLastIndex((_, at) => names(at, each.length));
  const last = each.findIndex((_, at) => names(0, at + 1));
  const before = each.slice(0, Math.max(first, 0));
  return (
    before.every((word) => OWNING.has(plainOf(word)) || isSmall(word)) &&
    each.slice(last + 1).every(isSmall)
  );
}

// A letter of a script that puts spaces between words. The long mark of Japanese has no script.
const SPACED = /[^\P{L}\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Thai}]/u;
// More letters than a clause that only denies has, in a language with no spaces between words.
const LONGEST_RUN = 60;
/** Tells whether a run is nothing, or made of nothing but `lists`. */
const runOnly = (lists: readonly string[]) => {
  const isMade = madeOf(phrases(lists, true));
  return (run: string): boolean => run === "" || isMade(fold(run));
};
const isBeside = runOnly([...RUN_DETAILS, ...RUN_BESIDE]);
const isBetween = runOnly([...RUN_DETAILS, ...RUN_BESIDE, ...RUN_JOINS]);
const isWho = runOnly(RUN_WHO);
const isBefore = runOnly([...RUN_WHO, ...RUN_BESIDE]);
const isEnding = runOnly([...RUN_ENDINGS, ...RUN_HANDS_IN]);

/** The phrases of `lists` as a run holds them, the longest first. */
const longestOf = (lists: readonly string[]): readonly string[] =>
  lists
    .flatMap(phrasesOf)
    .map(plainOf)
    .toSorted((one, other) => other.length - one.length);
const RUN_DENIALS = longestOf(RUN_DENIES);
const VISAS = longestOf(RUN_VISAS);
const JOINS = longestOf(RUN_JOINS);
const HANDS_IN = longestOf(RUN_HANDS_IN);

type Span = readonly [start: number, end: number];

/** Where `run` names an ID after `from`, in as few letters as it can. */
function idIn(run: string, from: number): Span | undefined {
  const places = Array.from({ length: run.length - from }, (_, at) => from + at);
  const last = places.find((at) => headsPrivate(run.slice(from, at + 1)));
  if (last === undefined) return undefined;
  const start = places.findLast((at) => at <= last && headsPrivate(run.slice(at, last + 1)));
  return [start ?? from, last + 1];
}

/** Where `run` names an ID or a visa, in order. */
function namesIn(run: string): readonly Span[] {
  const ids: Span[] = [];
  for (let next = idIn(run, 0); next !== undefined; next = idIn(run, next[1])) ids.push(next);
  const visas = Array.from(run, (_, at): Span[] => {
    const visa = VISAS.find((name) => run.startsWith(name, at));
    const isApart = !ids.some(([start, end]) => at >= start && at < end);
    return visa !== undefined && isApart ? [[at, at + visa.length]] : [];
  });
  return [...ids, ...visas.flat()].toSorted(([one], [other]) => one - other);
}

/** Whether `run` names documents, joined by a word for "and" or "or", and says nothing else. */
function onlyNames(run: string): boolean {
  const names = namesIn(run);
  const [first, last] = [names[0], names.at(-1)];
  if (first === undefined || last === undefined) return false;
  return (
    isBefore(run.slice(0, first[0])) &&
    isBeside(run.slice(last[1])) &&
    names.slice(1).every(([start], place) => {
      const between = run.slice(names[place]?.[1] ?? 0, start);
      return isBetween(between) && JOINS.some((join) => between.includes(join));
    })
  );
}

/**
 * Whether `clause`, in a language with no spaces between words, denies all it names. The documents
 * stand on one side of the denial and nothing else stands on the other, as "签证不需要护照" may
 * well ask for the second.
 */
function runDenies(clause: string): boolean {
  const run = plainOf(clause);
  const denial = RUN_DENIALS.find((words) => run.includes(words));
  if (denial === undefined || run.length > LONGEST_RUN) return false;
  if (!headsPrivate(clause)) return true;
  // A word of another script loses its bounds in a run, so an ID it names goes unseen.
  if (SPACED.test(run)) return false;
  const at = run.indexOf(denial);
  const [before, after] = [run.slice(0, at), run.slice(at + denial.length)];
  const handsIn = HANDS_IN.find((words) => after.startsWith(words)) ?? "";
  return (
    (onlyNames(before) && isEnding(after)) ||
    (isWho(before) && onlyNames(after.slice(handsIn.length)))
  );
}

/** `piece` without the yes it ends in, as a name such as "Pass" counts only when it stands alone. */
const withoutYes = (piece: string): string => {
  const each = piece.split(" ");
  return YESES.has(plainOf(each.at(-1) ?? "")) ? each.slice(0, -1).join(" ") : piece;
};

/** Whether `clause` denies each thing it names, as "Visa not required and passport required" doesn't. */
const deniesAll = (clause: string): boolean =>
  UNSPACED.test(clause)
    ? runDenies(clause)
    : holdsDenial(fold(clause)) &&
      piecesOf(clause, !deniesWithJa(fold(clause))).every(
        (piece) =>
          !(headsPrivate(piece) || headsPrivate(withoutYes(piece))) ||
          holdsDenial(fold(piece)) ||
          isOnlyNamed(piece),
      );

/**
 * Whether `words` are a sentence that says an ID isn't needed or never asked for, in each of its
 * clauses and with no condition, as "We never ask for bank details." does. Any other sentence that
 * names an ID may be about the fields under it.
 */
function isDenied(words: string): boolean {
  if (!/[.。।۔!！]\s*$/u.test(words) || COLON.test(words)) return false;
  const folded = fold(words);
  if (holdsAsking(folded) || holdsBound(folded)) return false;
  const clauses = words.split(/[,，،、;；.。।۔!！–—]/u).filter((clause) => /\p{L}/u.test(clause));
  return clauses.every(deniesAll);
}

/** Whether a line of `words`, which name an ID, only mentions it. */
export const onlyMentions = (words: string): boolean => saysAsIn(words) || isDenied(words);

/** Whether `words`, which name an ID, ask for what it says, as "Enter the details as in it" does. */
export const asksForParts = (words: string): boolean =>
  holdsAsking(fold(words)) && namesAPart(words) && !isDenied(words);

// The names of jobs, in the form a title has them in, a line for each language. A job whose name may
// stand before a document of its own, as "driver's licence" has it, is in DRIVERS.
const JOBS = [
  "clerk, officer, manager, specialist, assistant, coordinator, examiner, analyst, engineer, developer, technician, consultant, adviser, advisor, representative, administrator, supervisor, inspector, receptionist, secretary, intern, operator, agent, executive",
  "موظف, موظفه, مدير, مديره, اخصائي, اخصائيه, مساعد, مساعده, منسق, منسقه, مهندس, مهندسه, محاسب, محاسبه, مشرف, مشرفه, مندوب, سكرتير, سكرتيره, فني",
  "mütəxəssis, menecer, mühəndis, operator, köməkçi, inspektor",
  "কর্মকর্তা, ব্যবস্থাপক, সহকারী, প্রকৌশলী, বিশেষজ্ঞ",
  "специалист, мениджър, служител, асистент, инженер, инспектор, оператор, секретар, координатор, консултант",
  "referent, referentica, službenik, službenica, stručnjak, voditelj, voditeljica, inženjer, inženjerka, asistent, asistentica, menadžer, tajnica",
  "referent, referentka, úředník, úřednice, specialista, specialistka, manažer, manažerka, asistent, asistentka, inženýr, technik, operátor, úradník, úradníčka, špecialista, inžinier",
  "sagsbehandler, medarbejder, konsulent, leder, ingeniør, assistent, koordinator, tekniker, saksbehandler, konsulent, rådgiver, handläggare, specialist, ingenjör, chef, samordnare, administratör",
  "medewerker, medewerkster, adviseur, coördinator, specialist, beheerder, ingenieur, assistent",
  "spetsialist, juhataja, insener, assistent, teenindaja, asiantuntija, päällikkö, insinööri, assistentti, koordinaattori, virkailija, käsittelijä",
  "gestionnaire, responsable, chargé, chargée, assistant, assistante, ingénieur, ingénieure, technicien, technicienne, conseiller, conseillère, secrétaire, coordinateur, coordinatrice, agent, agente",
  "*sachbearbeiter, *sachbearbeiterin, *referent, *referentin, *berater, *beraterin, *leiter, *leiterin, *ingenieur, *ingenieurin, *assistent, *assistentin, *techniker, *technikerin, *fachkraft, *spezialist, *spezialistin",
  "υπάλληλος, υπεύθυνος, διευθυντής, μηχανικός, βοηθός, ειδικός, σύμβουλος, γραμματέας, συντονιστής, τεχνικός",
  "פקיד, פקידה, מנהל, מנהלת, מהנדס, מהנדסת, עוזר, עוזרת, מומחה, יועץ, רכז, רכזת, טכנאי",
  "क्लर्क, अधिकारी, प्रबंधक, सहायक, अभियंता, विशेषज्ञ",
  "ügyintéző, menedzser, *mérnök, asszisztens, tanácsadó, specialista, koordinátor, technikus, *vezető",
  "petugas, staf, manajer, asisten, insinyur, spesialis, teknisi, koordinator, pegawai, kerani, pengurus, pembantu, jurutera, juruteknik",
  "impiegato, impiegata, addetto, addetta, responsabile, specialista, assistente, ingegnere, tecnico, consulente, coordinatore, coordinatrice",
  "speciālists, speciāliste, vadītājs, vadītāja, inženieris, asistents, referents, konsultants, operators",
  "specialistas, specialistė, vadybininkas, vadybininkė, vadovas, vadovė, inžinierius, inžinierė, asistentas, konsultantas",
  "کارمند, کارشناس, مدیر, دستیار, مهندس, مشاور, منشی, تکنسین",
  "specjalista, specjalistka, referent, referentka, urzędnik, urzędniczka, kierownik, kierowniczka, asystent, asystentka, inżynier, konsultant, konsultantka, technik, koordynator",
  "analista, gerente, assistente, engenheiro, engenheira, técnico, técnica, coordenador, coordenadora, consultor, consultora, atendente, auxiliar, supervisor, supervisora",
  "specialist, referent, funcționar, funcționară, manager, inginer, asistent, asistentă, consultant, coordonator, tehnician, inspector",
  "специалист, менеджер, инженер, инспектор, помощник, ассистент, оператор, координатор, консультант, секретарь, администратор, начальник",
  "службеник, службеница, референт, стручњак, менаџер, инжењер, асистент, инспектор, секретар",
  "especialista, gestor, gestora, asistente, ingeniero, ingeniera, encargado, encargada, administrativo, administrativa, coordinador, coordinadora, asesor, asesora, secretario, secretaria",
  "uzmanı, uzman, müdürü, müdür, memuru, memur, asistanı, asistan, mühendisi, mühendis, görevlisi, sorumlusu, danışmanı, teknisyeni",
  "спеціаліст, спеціалістка, фахівець, фахівчиня, менеджер, менеджерка, інженер, інженерка, інспектор, помічник, помічниця, асистент, асистентка, оператор, адміністратор",
  "کلرک, افسر, مینیجر, معاون, انجینئر, ماہر",
  "nhân viên, chuyên viên, quản lý, kỹ sư, trợ lý, thư ký, trưởng phòng",
];
const RUN_JOBS = [
  "专员, 專員, 经理, 經理, 助理, 工程师, 工程師, 文员, 文員, 主管",
  "担当者, 事務員, マネージャー, エンジニア, アシスタント, スタッフ, コンサルタント",
  "담당자, 매니저, 엔지니어, 사무원, 컨설턴트",
  "เจ้าหน้าที่, ผู้จัดการ, วิศวกร, ผู้ช่วย, พนักงาน",
];
const DRIVERS = [
  "driver, courier, سائق, سائقه, sürücü, চালক, шофьор, vozač, vozačica, řidič, řidička, vodič, vodička",
  "chauffør, chaufför, sjåfør, *förare, *chauffeur, bestuurder, autojuht, *kuljettaja, chauffeur, chauffeuse, conducteur, conductrice",
  "*fahrer, *fahrerin, kurier, οδηγός, נהג, נהגת, ड्राइवर, चालक, sofőr, *sofőr, sopir, pengemudi, pemandu, autista, autotrasportatore",
  "vadītājs, šoferis, vairuotojas, vairuotoja, راننده, kierowca, motorista, șofer, водитель, возач, conductor, conductora, chofer, repartidor, şoför, şoförü, sürücüsü",
  "водій, ڈرائیور, tài xế, lái xe",
];
const RUN_DRIVERS = [
  "司机, 司機, 驾驶员, 駕駛員, ドライバー, 運転手, 운전기사, 드라이버, พนักงานขับรถ",
];
const holdsJob = finderOf([...phrases(JOBS), ...phrases(RUN_JOBS, true)]);
const holdsDriver = finderOf([...phrases(DRIVERS), ...phrases(RUN_DRIVERS, true)]);
// What a title puts after its job, as a condition, a place or a kind.
const AFTER_A_JOB = /[([（【,،;:|/–—]|\s-\s/;

// How far before a document its details may stand, as in "details of the passport", and the words
// of the document after them.
const NEAR_DETAILS = 5;

/** Whether `words` put details or a number to a document, as "Passport officer details" does. */
function detailsOne(words: string): boolean {
  if (UNSPACED.test(words)) return headsPrivate(words) && holdsDetails(fold(words));
  const each = words.trim().split(/\s+/);
  return each.some((word, at) => {
    if (!isBareNumber(word) && !holdsDetails(fold(each.slice(at, at + 2).join(" ")))) return false;
    const after = each.slice(at + 1, at + 1 + NEAR_DETAILS).join(" ");
    return headsPrivate(each.slice(0, at).join(" ")) || headsPrivate(after);
  });
}

/**
 * Whether the title `words` names a job, as "Passport office clerk" and "Driver (driving licence
 * required)" do. What it puts after its first mark is no part of the job's name, but a document's
 * details there, or anywhere, are what the form asks for.
 */
export function namesAJob(words: string): boolean {
  // "The manager's passport" is a passport.
  if (/\p{L}['’]s?(?=\s)/u.test(words)) return false;
  const [job = "", ...more] = words.split(AFTER_A_JOB);
  const folded = fold(job);
  const isJob = holdsJob(folded) || (holdsDriver(folded) && !headsPrivate(job));
  return isJob && ![job, ...more].some(detailsOne);
}
