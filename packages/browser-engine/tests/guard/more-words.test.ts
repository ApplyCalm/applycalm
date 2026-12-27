// The names of the controls that show more of a list, in every language the guard has words for. The
// labels here are written as pages show them, apart from the guard's own table, so a person who
// reads the language can check each one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { isPager, showsMore } from "../../src/guard/more-names.ts";
import { MORE_WORDS } from "../../src/guard/more-words.ts";
import { oddOnAButton } from "../../src/guard/odd.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { isRefused } from "../../src/guard/step-words.ts";

const NOWHERE = { inPager: false, afterList: false };
const PAGER = { inPager: true, afterList: false };
const LIST = { inPager: false, afterList: true };

// A name that says of what, one that doesn't, one with a page's number, a pager's label, and Apply.
const SHOWN: Record<string, readonly [string, string, string, string, string]> = {
  English: ["Show 20 more jobs", "LOAD MORE…", "Page 2 of 8", "Pagination", "Apply now"],
  Arabic: ["عرض المزيد من الوظائف", "عرض المزيد", "الصفحة 2 من 8", "ترقيم الصفحات", "تقديم الآن"],
  Bengali: ["আরও চাকরি দেখুন", "আরও দেখুন", "পৃষ্ঠা ২", "পেজিনেশন", "আবেদন করুন"],
  Bulgarian: ["Покажи още обяви", "Зареди още", "Страница 2", "Пагинация", "Кандидатствай"],
  Chinese: ["查看更多职位", "加载更多", "第2页", "分页", "立即申请"],
  Croatian: ["Prikaži više oglasa", "Učitaj više", "Stranica 2", "Paginacija", "Prijavi se"],
  Czech: ["Zobrazit další nabídky", "Načíst další", "Stránka 2", "Stránkování", "Odpovědět"],
  Danish: ["Vis flere job", "Vis flere", "Side 2", "Paginering", "Ansøg nu"],
  Dutch: ["Toon meer vacatures", "Meer laden", "Pagina 2", "Paginering", "Solliciteer nu"],
  Estonian: ["Järgmine leht", "Näita rohkem", "Leht 2", "Leheküljed", "Kandideeri"],
  Finnish: ["Näytä lisää työpaikkoja", "Näytä lisää", "Sivu 2", "Sivutus", "Hae nyt"],
  French: ["Voir plus d’offres", "Afficher plus", "Page 2", "Pagination", "Postuler"],
  German: [
    "Weitere 20 Stellen anzeigen",
    "Mehr laden",
    "Seite 2 von 8",
    "Seitennavigation",
    "Jetzt bewerben",
  ],
  Greek: ["Επόμενη σελίδα", "Εμφάνιση περισσότερων", "Σελίδα 2", "Σελιδοποίηση", "Υποβολή αίτησης"],
  Hebrew: ["הצג עוד משרות", "טען עוד", "עמוד 2", "עימוד", "הגש מועמדות"],
  Hindi: ["अगला पृष्ठ", "और देखें", "पृष्ठ 2", "पेजिनेशन", "आवेदन करें"],
  Hungarian: [
    "További állások betöltése",
    "Több megjelenítése",
    "2. oldal",
    "Lapozás",
    "Jelentkezem",
  ],
  Indonesian: [
    "Lihat lowongan lainnya",
    "Muat lebih banyak",
    "Halaman 2",
    "Navigasi halaman",
    "Lamar sekarang",
  ],
  Italian: ["Mostra altre offerte", "Carica altri", "Pagina 2", "Paginazione", "Candidati ora"],
  Japanese: ["求人をもっと見る", "もっと見る", "2ページ目", "ページネーション", "応募する"],
  Korean: ["채용공고 더보기", "더보기", "2 페이지", "페이지네이션", "지원하기"],
  Latvian: ["Nākamā lapa", "Rādīt vairāk", "Lapa 2", "Lapas", "Pieteikties"],
  Lithuanian: [
    "Rodyti daugiau skelbimų",
    "Rodyti daugiau",
    "Puslapis 2",
    "Puslapiavimas",
    "Kandidatuoti",
  ],
  Malay: ["Halaman seterusnya", "Lihat lagi", "Halaman 2", "Navigasi halaman", "Mohon sekarang"],
  Norwegian: ["Vis flere stillinger", "Last inn flere", "Side 2", "Paginering", "Søk nå"],
  Persian: ["صفحه بعدی", "نمایش بیشتر", "صفحه ۲", "صفحه بندی", "ارسال درخواست"],
  Polish: ["Pokaż więcej ofert", "Załaduj więcej", "Strona 2", "Stronicowanie", "Aplikuj"],
  Portuguese: ["Ver mais vagas", "Carregar mais", "Página 2", "Paginação", "Candidatar-se"],
  Romanian: ["Vezi mai multe joburi", "Încarcă mai multe", "Pagina 2", "Paginare", "Aplică acum"],
  Russian: ["Показать ещё 20 вакансий", "Показать ещё", "Страница 2", "Пагинация", "Откликнуться"],
  Serbian: ["Следећа страна", "Učitaj još", "Страна 2", "Пагинација", "Пријави се"],
  Slovak: [
    "Zobraziť ďalšie ponuky",
    "Načítať ďalšie",
    "Strana 2",
    "Stránkovanie",
    "Odpovedať na ponuku",
  ],
  Spanish: ["Ver más ofertas", "Cargar más", "Página 2", "Paginación", "Postularme"],
  Swedish: ["Visa fler jobb", "Ladda fler", "Sida 2", "Paginering", "Ansök nu"],
  Thai: ["ดูงานเพิ่มเติม", "โหลดเพิ่มเติม", "หน้า 2", "การแบ่งหน้า", "สมัครงาน"],
  Turkish: ["Daha fazla ilan göster", "Daha fazla yükle", "Sayfa 2", "Sayfalama", "Hemen başvur"],
  Ukrainian: ["Показати більше вакансій", "Показати ще", "Сторінка 2", "Пагінація", "Відгукнутися"],
  Urdu: ["مزید ملازمتیں", "مزید دیکھیں", "صفحہ 2", "صفحات", "درخواست دیں"],
  Vietnamese: ["Xem thêm việc làm", "Xem thêm", "Trang 2", "Phân trang", "Ứng tuyển ngay"],
};

void test("English, Arabic and every language of the guard's lists but one has its words", () => {
  const listed = LANGUAGES.map(({ language }) => language);
  // The guard takes its "ə" for a phonetic letter, which it refuses on every button.
  assert.equal(oddOnAButton("növbəti səhifə"), true);
  const all = ["English", "Arabic", ...listed.filter((language) => language !== "Azerbaijani")];
  assert.deepEqual(MORE_WORDS.map(({ language }) => language).toSorted(), all.toSorted());
  assert.deepEqual(Object.keys(SHOWN).toSorted(), all.toSorted());
});

void test("a page's own labels are read in each language", () => {
  for (const [language, [clear, unclear, page, pager, apply]] of Object.entries(SHOWN)) {
    const told = (name: string) => `${language}: ${name}`;
    assert.equal(showsMore(clear, NOWHERE), true, told(clear));
    assert.equal(showsMore(unclear, NOWHERE), false, told(unclear));
    assert.equal(showsMore(unclear, LIST), true, told(unclear));
    assert.equal(showsMore(page, LIST), false, told(page));
    assert.equal(showsMore(page, PAGER), true, told(page));
    assert.equal(isPager(pager), true, told(pager));
    for (const name of [apply, `${clear} ${apply}`, `${apply} ${clear}`])
      assert.equal(showsMore(name, { inPager: true, afterList: true }), false, told(name));
  }
});

// Words that make the press the person's, which no list of a language's own holds for these two.
const PERSONS = "apply submit send save follow connect message تقديم ارسال حفظ متابعة تواصل رسالة";

void test("no listed name holds a word that sends, agrees, pays, saves or names a file", () => {
  const holds = (name: string) => PERSONS.split(" ").some((word) => name.split(" ").includes(word));
  const wrong = MORE_WORDS.flatMap(({ language, more, some, next, page }) =>
    [more, some, next, page]
      .flatMap(phrasesOf)
      .filter((name) => isRefused(name) || holds(name) || oddOnAButton(name))
      .map((name) => `${language}: ${name}`),
  );
  assert.deepEqual(wrong, []);
  assert.ok(
    PERSONS.split(" ")
      .slice(0, 3)
      .every((word) => namesSending(word, "button")),
  );
});

void test("a long name is read at once", () => {
  assert.equal(showsMore("load more ".repeat(20_000), LIST), false);
});
