// Whether a line counts a step of a form, as "Schritt 2/3", "Etape 2 sur 3" or "2 از 3", in any
// language (../arrived-in.ts). The name of the step may stand after a dash or in a bracket.
const OF_ALL =
  "von|van|av|af|sur|de|di|din|z|ze|zo|от|из|із|з|od|од|απο|από|מתוך|از|میں سے|में से|এর|dari|daripada|trên|trong";
const STEP = new RegExp(
  `^((?:[\\p{L}\\p{M}]+[\\s:]+){0,2})(\\p{N}{1,2})(?:\\s*/\\s*|\\s*(of|من|${OF_ALL})\\s*)(\\p{N}{1,2})(\\s+[\\p{L}\\p{M}]+)?(\\s*[-–—|·•(]\\s*\\p{L}.*)?$`,
  "u",
);
// The words for a step, a page or a part, and for how far the form is, with an ending of a letter
// or two. A count beside other words may be of jobs or stars, or a date.
const WORDS = [
  "step|page|part|section|stage|phase|screen|progress|form",
  "schritt|seite|teil|abschnitt|fortschritt|stap|deel|onderdeel|voortgang",
  "steg|sida|trinn|trin|side|framsteg|fremdrift|fremskridt|vaihe|sivu|osa|edistyminen",
  "étape|etape|partie|progression|avancement|paso|página|parte|sección|etapa|progreso",
  "passo|progresso|andamento|passaggio|pagina|fase|sezione|avanzamento|pas|progres",
  "krok|strona|etap|część|postęp|strana|část|postup|průběh|časť|priebeh|korak|stranica|napredak",
  "стъпка|страница|част|напредък|шаг|часть|этап|раздел|прогресс|крок|сторінка|частина|етап|розділ|прогрес|корак|страна|напредак",
  "lépés|oldal|rész|folyamat|βήμα|σελίδα|μέρος|στάδιο|πρόοδος|adım|sayfa|bölüm|aşama|ilerleme",
  "שלב|עמוד|חלק|התקדמות|(?:ال)?(?:خطوة|خطوات|صفحة|مرحلة|قسم|تقدم)|مرحله|گام|صفحه|بخش|پیشرفت|مرحلہ|قدم|صفحہ",
  "चरण|पृष्ठ|पेज|भाग|प्रगति|ধাপ|পৃষ্ঠা|অংশ|অগ্রগতি|langkah|halaman|bagian|bahagian|tahap|kemajuan|bước|trang|phần",
  "ステップ|ページ|進捗|단계|페이지|진행|步骤|步驟|页|頁|进度|進度|ขั้นตอน|หน้า|ความคืบหน้า",
].join("|");
const STEP_WORD = new RegExp(`(?<![\\p{L}\\p{M}])(?:${WORDS})\\p{L}{0,2}(?![\\p{L}\\p{M}])`, "u");

// "2von3" counts a step, "12af34" may be a reference.
const GLUED = /\p{N}[\p{L}\p{M}]+\p{N}/u;

// A small Turkish "İ" is an "i" and a dot of its own.
const small = (text: string) => text.normalize("NFKC").toLowerCase().replaceAll("\u0307", "");

/**
 * Whether `raw`, after the words `label` and a colon, counts a step of a form. "24/7", "2–3 Tage"
 * and "1 of 12 jobs" do not.
 */
export function isStep(raw: string, label: string): boolean {
  const said = small(raw).trim();
  const [whole = "", before = "", at = "", of = "", last = "", unit = "", name = ""] =
    STEP.exec(said) ?? [];
  if (whole === "") return false;
  // English and Arabic count anything so, and a line with a name after the count may hold a date.
  // With a name after it, "05/12" may be a date, a grade or a number of the page's own.
  const labelled = name === "" ? "" : `${small(label)} `;
  const words = `${labelled}${before}${unit}`.trim();
  const mayCount = of === "of" || of === "من" || name !== "";
  if (mayCount && words !== "" && !STEP_WORD.test(words)) return false;
  const count = said.slice(0, said.length - name.length);
  if (GLUED.test(count) && (of.length < 2 || (of.length < 3 && last.length > 1))) return false;
  return at.length < last.length || (at.length === last.length && at <= last);
}
