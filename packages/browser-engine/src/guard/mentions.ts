// Words that mention an ID and head none of its parts: a job's title, a sentence, a line that says
// a name is as in a passport, and the Yes and No of a question (heads.ts; ARCHITECTURE §4.4). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { fold } from "./fold.ts";
import { headsPrivate, MORE_ASKING } from "./id-parts.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { finderOf, inTables, startOf } from "./phrases.ts";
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

// Words before a document that say something is as in it, a line for each language.
const AS = [
  "as, same as, the same as, like, per, exactly as, exactly like, according to, must match, matching, should match, matches, identical to, in line with",
  "كما, حسب, وفق, وفقا, طبق, طبقا, مطابق, مطابقه, مثل, تماما كما",
  "как, както, така както, точно както, според, съгласно",
  "kao, isto kao, kako, prema, sukladno, u skladu, као, како, према, у складу",
  "jak, jako, stejně jako, podle, dle, přesně jak, tak jak, rovnako ako, ako, podľa",
  "som, ligesom, samme som, ifølge, i henhold, præcis som, slik, akkurat som, likt, enligt, precis som, samma som",
  "zoals, volgens, conform, hetzelfde als, precies zoals, net als",
  "nagu, vastavalt, täpselt nagu, kuten, täsmälleen kuten, samoin kuin",
  "comme, tel que, telle que, tels que, selon, conformément, conforme, identique, exactement comme, d'après",
  "wie, laut, gemäß, gemäss, entsprechend, genau wie, so wie, lt, identisch",
  "όπως, σύμφωνα, ακριβώς όπως, κατά",
  "כמו, כפי, בדיוק כפי, לפי, בהתאם, כמופיע, כרשום",
  "ahogy, ahogyan, úgy ahogy, pontosan ahogy",
  "sesuai, seperti, sama dengan, sama seperti, menurut, mengikut, persis seperti, berdasarkan",
  "come, così come, secondo, conforme, esattamente come, uguale",
  "kā, tāpat kā, saskaņā, atbilstoši, precīzi kā, kaip, taip kaip, pagal, tiksliai kaip",
  "طبق, مطابق, مانند, همانند, بر اساس",
  "tak jak, tak samo jak, zgodnie, zgodne, według, wg, dokładnie jak",
  "como, tal como, tal y como, conforme, segundo, de acordo, igual, exatamente como, según, de acuerdo, exactamente como",
  "ca, ca în, așa cum, conform, la fel ca, exact ca, potrivit",
  "так как, точно как, согласно, в соответствии, как в, как и",
  "як, так як, точно як, згідно, відповідно",
  "giống, như, đúng như, theo",
];
const RUN_AS = [
  "与, 與, 如, 同, 和, 按, 按照, 根据, 根據, 依照",
  "ตาม, เหมือน, เหมือนกับ, ตรงกับ, ตรงตาม",
];
// The same where the language puts them after the document.
const AS_AFTER = [
  "olduğu kimi, kimi, uyğun olaraq",
  "অনুযায়ী, অনুসারে, মতো, মত",
  "mukaan, mukaisesti, mukainen, järgi, kohaselt",
  "के अनुसार, अनुसार, जैसा, जैसे",
  "szerint, szerinti, szereplő",
  "olduğu gibi, gibi, göre, ile aynı",
  "کے مطابق, جیسا, جیسے",
];
const RUN_AS_AFTER = [
  "と同じ, のとおり, の通り, に記載, と一致",
  "과동일, 와동일, 과같은, 와같은, 과같이, 와같이, 에기재된, 에적힌, 대로",
];
const startsAs = startOf([...phrases(AS), ...phrases(RUN_AS, true)], []);
const holdsAsAfter = finderOf([...phrases(AS_AFTER), ...phrases(RUN_AS_AFTER, true)]);

/** Whether `words` say that something is as in a document, and name none before they say so. */
function saysAsIn(words: string): boolean {
  if (holdsAsAfter(fold(words))) return true;
  const each = words.split(/\s+/);
  return each.some(
    (_, at) =>
      startsAs(fold(each.slice(at).join(" "))) && !headsPrivate(each.slice(0, at).join(" ")),
  );
}

// A shorter line that ends in a full stop may be a title with a word cut short, as "Pass. no." is.
const SENTENCE_WORDS = 5;
const SENTENCE_LETTERS = 12;
const holdsAsking = finderOf([
  ...phrases(["enter, type, provide, give, fill, complete, write, add"]),
  ...MORE_ASKING,
  // "For" is in the Nordic tables, and in many an English sentence that asks for nothing.
  ...inTables(LANGUAGES, ({ asking }) => asking).filter(({ text }) => !/^f[oö]r$/.test(text)),
]);

/** Whether `words` are a sentence that asks for nothing, as "We never ask for bank details." is. */
function isTold(words: string): boolean {
  if (!/[.。।۔!！]\s*$/u.test(words)) return false;
  const isLong = UNSPACED.test(words)
    ? Array.from(words).length >= SENTENCE_LETTERS
    : words.trim().split(/\s+/).length >= SENTENCE_WORDS;
  return isLong && !holdsAsking(fold(words));
}

/** Whether a line of `words`, which name an ID, only mentions it. */
export const onlyMentions = (words: string): boolean => saysAsIn(words) || isTold(words);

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

/**
 * Whether the title `words` names a job, as "Passport office clerk" and "Driver (driving licence
 * required)" do. What it puts after its first mark is no part of the job's name.
 */
export function namesAJob(words: string): boolean {
  // "The manager's passport" is a passport.
  if (/\p{L}['’]s?(?=\s)/u.test(words)) return false;
  const [job = ""] = words.split(AFTER_A_JOB, 1);
  const folded = fold(job);
  return holdsJob(folded) || (holdsDriver(folded) && !headsPrivate(job));
}
