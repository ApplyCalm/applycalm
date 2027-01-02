import assert from "node:assert/strict";
import { test } from "node:test";
import { foldedWords } from "../src/guard/fold.ts";
import { MONTH_NAMES } from "../src/month-names.ts";

const at = (name: string) =>
  MONTH_NAMES.flatMap((names, month) =>
    names.split("|").includes(foldedWords(name)) ? [month + 1] : [],
  );

void test("a month is known by its name in many languages, and by both kinds of Arabic names", () => {
  const january = "January Jan يناير جانفي Januar janvier enero styczeń январь Ocak 一月 Januari";
  for (const name of january.split(" ")) assert.deepEqual(at(name), [1], name);
  for (const name of ["كانون الثاني", "كانون ثاني", "de gener", "ม.ค.", "нэгдүгээр сар"])
    assert.deepEqual(at(name), [1], name);
  for (const name of ["سبتمبر", "أيلول", "شتنبر", "Sept.", "wrzesień", "Eylül", "сентября"])
    assert.deepEqual(at(name), [9], name);
});

void test("the months of the Hijri and of the Persian calendar are known by their names", () => {
  const hijri =
    "محرم|صفر|ربيع الأول|ربيع الآخر|جمادى الأولى|جمادى الآخرة|رجب|شعبان|رمضان|شوال|ذو القعدة|ذو الحجة";
  const persian = "فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند";
  for (const names of [hijri, persian])
    for (const [month, name] of names.split("|").entries())
      assert.deepEqual(at(name), [month + 1], name);
});

// The months of each language the guard has a table of. Japanese, Korean and Vietnamese write them as
// numbers, which a title reads without a name.
const YEARS = {
  en: "January|February|March|April|May|June|July|August|September|October|November|December",
  ar: "يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر",
  "ar-SY":
    "كانون الثاني|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين الأول|تشرين الثاني|كانون الأول",
  "ar-MA": "يناير|فبراير|مارس|أبريل|ماي|يونيو|يوليوز|غشت|شتنبر|أكتوبر|نونبر|دجنبر",
  az: "yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr",
  bn: "জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর",
  bg: "януари|февруари|март|април|май|юни|юли|август|септември|октомври|ноември|декември",
  zh: "一月|二月|三月|四月|五月|六月|七月|八月|九月|十月|十一月|十二月",
  hr: "siječanj|veljača|ožujak|travanj|svibanj|lipanj|srpanj|kolovoz|rujan|listopad|studeni|prosinac",
  cs: "leden|únor|březen|duben|květen|červen|červenec|srpen|září|říjen|listopad|prosinec",
  da: "januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december",
  nl: "januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december",
  et: "jaanuar|veebruar|märts|aprill|mai|juuni|juuli|august|september|oktoober|november|detsember",
  fi: "tammikuu|helmikuu|maaliskuu|huhtikuu|toukokuu|kesäkuu|heinäkuu|elokuu|syyskuu|lokakuu|marraskuu|joulukuu",
  fr: "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre",
  de: "Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember",
  el: "Ιανουάριος|Φεβρουάριος|Μάρτιος|Απρίλιος|Μάιος|Ιούνιος|Ιούλιος|Αύγουστος|Σεπτέμβριος|Οκτώβριος|Νοέμβριος|Δεκέμβριος",
  he: "ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר",
  hi: "जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्तूबर|नवंबर|दिसंबर",
  hu: "január|február|március|április|május|június|július|augusztus|szeptember|október|november|december",
  id: "Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember",
  it: "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre",
  lv: "janvāris|februāris|marts|aprīlis|maijs|jūnijs|jūlijs|augusts|septembris|oktobris|novembris|decembris",
  lt: "sausis|vasaris|kovas|balandis|gegužė|birželis|liepa|rugpjūtis|rugsėjis|spalis|lapkritis|gruodis",
  ms: "Januari|Februari|Mac|April|Mei|Jun|Julai|Ogos|September|Oktober|November|Disember",
  nb: "januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember",
  pl: "styczeń|luty|marzec|kwiecień|maj|czerwiec|lipiec|sierpień|wrzesień|październik|listopad|grudzień",
  pt: "janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro",
  ro: "ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie",
  ru: "январь|февраль|март|апрель|май|июнь|июль|август|сентябрь|октябрь|ноябрь|декабрь",
  sr: "јануар|фебруар|март|април|мај|јун|јул|август|септембар|октобар|новембар|децембар",
  "sr-Latn": "januar|februar|mart|april|maj|jun|jul|avgust|septembar|oktobar|novembar|decembar",
  sk: "január|február|marec|apríl|máj|jún|júl|august|september|október|november|december",
  es: "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre",
  sv: "januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december",
  th: "มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม",
  tr: "Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık",
  uk: "січень|лютий|березень|квітень|травень|червень|липень|серпень|вересень|жовтень|листопад|грудень",
  ur: "جنوری|فروری|مارچ|اپریل|مئی|جون|جولائی|اگست|ستمبر|اکتوبر|نومبر|دسمبر",
};

void test("each language has twelve months, and each of them stands for its own", () => {
  assert.equal(MONTH_NAMES.length, 12);
  for (const [language, names] of Object.entries(YEARS)) {
    const months = names.split("|");
    assert.equal(months.length, 12, language);
    for (const [month, name] of months.entries())
      assert.ok(at(name).includes(month + 1), `${language} ${name}`);
  }
});

void test("a name that is two months in two languages stands for both, and no other does", () => {
  for (const [name, months] of [
    ["listopad", [10, 11]],
    ["listopada", [10, 11]],
    ["lis", [10, 11]],
    ["lip", [6, 7]],
    ["srp", [7, 8]],
    ["meh", [1, 6]],
  ] as const)
    assert.deepEqual(at(name), months, name);
  const all = MONTH_NAMES.flatMap((names) => names.split("|"));
  const shared = new Set(all.filter((name, place) => all.indexOf(name) !== place));
  assert.equal(shared.size, 6);
});
