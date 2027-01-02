// The words of a button or a link that takes a file of this computer, and of the file field it may
// open: in English and Arabic here, and in every language that has a table in takes-file.ts. By them
// a read finds what stands for a file field its page hides (labelled.ts), and an upload presses a
// button that makes its field. The guard judges the field itself as well, and refuses one drawn as a
// button that also sends (ARCHITECTURE §4.4).
import { givesAFile } from "./gives-file.ts";
import { waysOf } from "./readings.ts";
import { leadsIn } from "./sends.ts";
import { sendsAsWell } from "./step-words.ts";
import { asksForFile, onlyAsksForFile } from "./takes-file.ts";
import { isOne, setOf, wordsOf } from "./words.ts";

// Words that ask for a file by themselves.
export const TAKES = setOf(
  "upload attach browse ارفاق ارفق ارفقي رفع ارفع ارفعي تصفح تصفحي استعراض",
);
// Words that may ask for anything, so one asks for a file only beside a word for a file.
const PICKS = setOf(
  "choose select add drop drag pick insert اختر اختاري اختيار حدد حددي تحديد اضف اضيفي اضافه اسحب اسحبي سحب اسحبه",
);

const PHOTOS = setOf(
  "photo photos picture pictures image images img avatar headshot portrait selfie صوره صور صورتك صورتي",
);
// What a file may be, each with the words that say so.
const KINDS = [
  PHOTOS,
  setOf("cv cvs resume resumes résumé résumés curriculum سيره سيرتك سيرتي"),
  setOf("letter letters motivation خطاب رساله"),
  setOf("certificate certificates diploma degree transcript شهاده شهادات شهادتك"),
];
export const FILES = new Set([
  ...setOf("file files document documents attachment attachments pdf"),
  ...setOf("ملف ملفا ملفات ملفك ملفاتك مستند مستندا مستندات مرفق مرفقا مرفقات"),
  ...KINDS.flatMap((kind) => [...kind]),
]);

// Other words the name of a button that only takes a file may hold, as in "Drag and drop your cover
// letter here, or browse this computer (PDF, 5 MB max)". A button with one more word is the person's.
const AROUND = setOf(
  [
    "a an the your my our this here to or and from on in of for by as only new another more other it",
    "computer device desktop laptop phone folder local please click tap press now",
    "cover vitae academic supporting supported additional relevant portfolio reference references",
    "format formats type types size max maximum up mb kb doc docx odt rtf txt png jpg jpeg",
    "optional required",
    "الي هنا او من علي هذا جهازك جهاز كمبيوترك الكمبيوتر حاسوبك هاتفك مجلد جديد جديده اخر اخري",
    "ذاتيه ذاتي تغطيه تعريفي توصيه خبره خاص خاصه بك لك انقر اضغط اسقط افلت يرجي الرجاء",
    "اختياري مطلوب صيغه بصيغه حجم اقصي حد",
  ].join(" "),
);
// A size, as in "5MB".
const SIZE = /^\d+(?:mb|kb)?$/;

// Words of a control that drops what the page holds.
export const DROPS = new Set([
  ...setOf("remove delete clear cancel reset discard withdraw restart"),
  ...setOf("حذف احذف احذفي ازاله ازل ازيلي مسح امسح امسحي الغاء الغي تجاهل"),
]);
// Words of a control that brings no file of this computer, or drops one.
const NOT = new Set([
  ...DROPS,
  ...setOf("paste type write download view preview submit"),
  ...setOf("dropbox drive onedrive icloud linkedin indeed url"),
  ...setOf("لصق الصق اكتب تنزيل عرض معاينه درايف دروبوكس لينكد"),
]);
// Arabic has one word for "upload" and "download". It is the first beside a word for a file, unless
// that file is the page's own: an empty form to fill in, or what it says of the job.
const LOADS = setOf("تحميل حمل حملي");
const PAGES_OWN = setOf("نموذج نماذج قالب قوالب استماره استمارات وصف توصيف وظيفي تفاصيل اعلان");
// Words that send the application when they tell what the control does, as "attach and send" does.
// In "upload your CV to apply" and "the application letter" they tell what the file is for.
const SENDS = setOf("submit apply send ارسال ارسل ارسلي تقديم قدم قدمي");
const AND = setOf("and then و ثم");
// More words than these are a page's text, and no control's.
const MOST_WORDS = 30;

/**
 * Whether the word at `at` of `words` is what a control that says them does, or one more thing it
 * does. "Click to apply" does it, and "To apply, upload your CV" tells what the file is for.
 */
const isDone = (words: readonly string[], at: number): boolean =>
  AND.has(words[at - 1] ?? "") ||
  (words[at]?.startsWith("و") ?? false) ||
  (words[0] !== "to" && words.slice(0, at).every(leadsIn));

const saidIn = (words: string) => wordsOf(words.replaceAll(/[&+]/g, " and "));

// What parts two things a control does, as in "Upload CV / Submit application". After a comma the
// second may be what a file is, so only one that sends counts.
const PARTS = /[;؛/|]/;
const COMMA = /[,،、,]/;

/**
 * Whether a control that says `words` sends the application, whatever else it does, and not only a
 * file, as "Enviar CV" does. Words of two scripts keep no order the rules know, so a word that sends counts anywhere in them.
 */
export const alsoSends = (words: string): boolean =>
  words
    .split(PARTS)
    .filter((part) => !waysOf(part).some(givesAFile))
    .some((part) =>
      waysOf(part).some(
        (way, reading) =>
          sendsAsWell(way) ||
          way.split(COMMA).slice(1).some(sendsAsWell) ||
          saidIn(way).some(
            (word, at, each) => isOne(word, SENDS) && (reading > 0 || isDone(each, at)),
          ),
      ),
    );

const holds = (each: readonly string[], of: ReadonlySet<string>): boolean =>
  each.some((word) => isOne(word, of));
/** Whether the words `each` ask for a file, in English or Arabic. */
const asks = (each: readonly string[]): boolean =>
  holds(each, TAKES) || ((holds(each, PICKS) || holds(each, LOADS)) && holds(each, FILES));

/** Whether a control that says `words` asks for a file, whatever else it says. */
export const mayTakeFile = (words: string): boolean => asks(saidIn(words)) || asksForFile(words);

/** Whether a control that says `words` takes a file of this computer, and does not send as well. */
export function takesFile(words: string): boolean {
  const each = saidIn(words);
  const has = (of: ReadonlySet<string>) => holds(each, of);
  if (each.length > MOST_WORDS || has(NOT) || alsoSends(words)) return false;
  if (has(LOADS) && has(PAGES_OWN)) return false;
  return asks(each) || onlyAsksForFile(words);
}

/**
 * Whether a button named `words` asks for a file and says nothing else, so an upload may press it:
 * each of its words is one the lists of one language know. "Upload CV and finish" may do more.
 */
export function onlyTakesFile(words: string): boolean {
  if (!takesFile(words)) return false;
  const known = [TAKES, PICKS, LOADS, FILES, AROUND];
  const saysNoMore = (word: string) => SIZE.test(word) || known.some((of) => isOne(word, of));
  return saidIn(words).every(saysNoMore) || onlyAsksForFile(words);
}

// The types a file field takes when it takes pictures alone.
const PICTURE_TYPE = /^(?:image\/.*|\.(?:png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?))$/;

// What a page's own name joins to a short word, as in "mycv", "cvfile" and "img2".
const JOINED =
  /^(?:my|your|upload|attach|user|candidate|applicant)?(.+?)(?:upload|input|field|file)?\d*$/;
// An Arabic word is written apart in a page's own names, and one of few letters stands inside others.
const LONG = /^[a-z]\p{L}{3}/u;
// JOINED slows with the square of a word's length, and no page names a field with a longer one.
const LONGEST = 60;

/** Whether `word` says `kind`, also as a page's own name joins it, as in "uploadimage" and "cvfile". */
const saysKind = (word: string, kind: ReadonlySet<string>): boolean =>
  isOne(word, kind) ||
  (word.length <= LONGEST && kind.has(JOINED.exec(word)?.[1] ?? "")) ||
  [...kind].some(
    (one) =>
      LONG.test(one) &&
      (word.startsWith(one) || word.endsWith(one) || (one.length > 4 && word.includes(one))),
  );

// The same kinds in other languages, by what their words start with or hold, as a page names its
// field or a button by one: "bewerbungsfoto", "Lebenslauf hochladen".
const STEMS = [
  /foto|φωτογραφ|фото|снимк|תמונ|फ़?ोटो|तस्वीर|ছবি|写真|照片|相片|사진|รูปถ่าย|รูปภาพ|عکس|تصویر|lichtbild|profilbild|bilde|billede|fénykép|zdjęci|nuotrauk|attēl|resim|slika|gambar|imagen|imagem|immagin|poză/u,
  /lebenslauf|curr[ií]cul|životopis|zivotopis|биограф|резюме|biografij|βιογραφικ|ansioluettelo|önéletrajz|özgeçmiş|履歴書|経歴書|简历|簡歷|履歷|이력서|קורות חיים|रिज्यूमे|बायोडाटा|सीवी|সিভি|জীবনবৃত্তান্ত|เรซูเม่|ประวัติย่อ|رزومه|سی وی|życiorys|sơ yếu lý lịch|gyvenimo aprašym|elulookirjeldus|meritförteckning/u,
  /anschreiben|motivat|motiva[cč]|мотивац|сопровод|супров|(?<!\p{L})(?:lettre|lettera|carta|scrisoare)|personligt brev|følgebrev|ön yazı|求职信|求職信|자기소개서/u,
  /zeugnis|certific|zertifi|сертифик|диплом|świadect|证书|證書|証明書|증명서/u,
];
const PICTURE_FILE = /\.(?:png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?)$/i;

/** The kinds of file `words` name, each word of a page's own name apart, as in "profilePhoto". */
function kindsOf(words: string): ReadonlySet<string>[] {
  const each = wordsOf(words.replaceAll(/(?<=[a-z\d])(?=[A-Z])/g, " "));
  const text = words.normalize("NFC").toLowerCase();
  return KINDS.filter(
    (kind, at) => each.some((word) => saysKind(word, kind)) || STEMS[at]?.test(text) === true,
  );
}

/** Whether a file field that takes the types `accept` takes pictures alone. */
function takesPictures(accept: string | null): boolean {
  const types = (accept ?? "").split(",").map((type) => type.trim().toLowerCase());
  const named = types.filter((type) => type !== "");
  return named.length > 0 && named.every((type) => PICTURE_TYPE.test(type));
}

/** A file field's own words, its id, name and label, and the types it takes. */
interface FileField {
  readonly own: string;
  readonly accept: string | null;
}

/** Whether `words` ask for a photo and for no other kind of file. */
const asksForPhoto = (words: string): boolean => {
  const [kind, ...others] = kindsOf(words);
  return kind === PHOTOS && others.length === 0;
};

/**
 * Whether the file at `path` is no picture and is asked for as one: by the types a field takes, or by
 * any of `said`, the name of the button that opens it, its own names and the words around it.
 */
export const wantsAPhoto = (
  accept: string | null,
  said: readonly string[],
  path: string,
): boolean => !PICTURE_FILE.test(path) && (takesPictures(accept) || said.some(asksForPhoto));

/**
 * Whether a control the read shows as `shown` may open a file field by the field's own words, its
 * id, name and label, and the types it takes. It may not when each names a kind of file and no kind
 * is in both, as "Upload resume" beside a field for a photo.
 */
export function fitsField(shown: string, { own, accept }: FileField): boolean {
  const field = [...kindsOf(own), ...(takesPictures(accept) ? [PHOTOS] : [])];
  const asked = kindsOf(shown);
  return field.length === 0 || asked.length === 0 || asked.some((kind) => field.includes(kind));
}
