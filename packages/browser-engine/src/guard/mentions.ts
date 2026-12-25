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
  DETAILS,
  RUN_AS,
  RUN_AS_AFTER,
  RUN_ASKS,
  RUN_BOUNDS,
  RUN_DENIES,
  RUN_DETAILS,
} from "./mention-words.ts";
import { finderOf, startOf } from "./phrases.ts";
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
const holdsAsking = finderOf([...phrases(ASKS), ...phrases(RUN_ASKS, true)]);
const holdsBound = finderOf([...phrases(BOUNDS), ...phrases(RUN_BOUNDS, true)]);

// A shorter word that names a part in one language is an article or a preposition in another.
const FEWEST_LETTERS = 3;
// The most words a part of an ID has, as "place of issue" does.
const PART_WORDS = 3;

/** Whether `words` name something an ID says: its details, or a part of it, as a number or a date. */
function namesAPart(words: string): boolean {
  if (holdsDetails(fold(words))) return true;
  const each = words.split(/[\s,،、;:]+/).filter((word) => word !== "");
  return each.some((first, at) => {
    if (Array.from(first).length < FEWEST_LETTERS && !UNSPACED.test(first)) return false;
    const next = each.slice(at, at + PART_WORDS);
    return next.some((_, last) => isPartOfId(next.slice(0, last + 1).join(" ")));
  });
}

const COLON = /[:：]/;
const ANDS = new Set(["and", ...LANGUAGES.flatMap(({ and }) => phrasesOf(and))].map(plainOf));
// Arabic writes its "and" as the first letter of the word after it.
const JOINED_AND = /^و(?=\p{L}{3})/u;

/** What `words` say between their commas and each "and" of any language, in order. */
function piecesOf(words: string): string[] {
  const pieces: string[][] = [[]];
  for (const word of words.split(/\s+|(?<=[,،、;])/)) {
    if (JOINED_AND.test(word) || ANDS.has(plainOf(word))) pieces.push([]);
    if (!ANDS.has(plainOf(word))) pieces.at(-1)?.push(word.replace(JOINED_AND, ""));
    if (/[,،、;]$/.test(word)) pieces.push([]);
  }
  return pieces.map((piece) => piece.join(" "));
}

/**
 * Whether `words` say that something is as in a document, and name neither one before they say so
 * nor what of it. A line that ends in a colon says so of the fields under it.
 */
function saysAsIn(words: string): boolean {
  if (COLON.test(words) || holdsDetails(fold(words))) return false;
  if (holdsAsAfter(fold(words))) return !namesAPart(words);
  const each = words.split(/\s+/);
  const at = each.findIndex((_, place) => startsAs(fold(each.slice(place).join(" "))));
  if (at === -1) return false;
  const [before, after] = [each.slice(0, at).join(" "), each.slice(at).join(" ")];
  return !headsPrivate(before) && !namesAPart(before) && !piecesOf(after).slice(1).some(namesAPart);
}

// The most letters of a word such as "su", "Ihr" and "the", which says nothing of what is asked.
const SMALL_WORD = 3;

/** Whether `word` beside an ID's name says nothing more, as "your" and "number" do. */
const isSmall = (word: string): boolean =>
  Array.from(word).length <= SMALL_WORD || isAsking(fold(word)) || namesAPart(word);

/** Whether `words`, which name an ID, do no more, as "your passport" does. */
function isOnlyNamed(words: string): boolean {
  const each = words.trim().split(/\s+/);
  const names = (from: number, to: number) => headsPrivate(each.slice(from, to).join(" "));
  const first = each.findLastIndex((_, at) => names(at, each.length));
  const last = each.findIndex((_, at) => names(0, at + 1));
  return [...each.slice(0, Math.max(first, 0)), ...each.slice(last + 1)].every(isSmall);
}

/** Whether `clause` denies each thing it names, as "Visa not required and passport required" doesn't. */
const deniesAll = (clause: string): boolean =>
  holdsDenial(fold(clause)) &&
  piecesOf(clause).every(
    (piece) => !headsPrivate(piece) || holdsDenial(fold(piece)) || isOnlyNamed(piece),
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
  const clauses = words.split(/[,،、;.。।۔!！–—]/u).filter((clause) => /\p{L}/u.test(clause));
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
