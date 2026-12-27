// The names of the controls that show more of a list of jobs, in each language the guard has words for
// (ARCHITECTURE §4.4). A name counts only as a whole, less its numbers, so no other word stands beside
// it. Case, accents and marks make no difference (fold.ts).
// Azerbaijani has none: most of its names hold a letter the guard takes for an odd one on any button.

interface MoreWords {
  /** The language's name in English. */
  readonly language: string;
  /** Names that show more of the list wherever they stand. */
  readonly more: string;
  /** Names that do so only inside a labelled pager, as a form's step may have them too. */
  readonly next: string;
  /** What stands beside a page's number there. */
  readonly page: string;
  /** What a page labels its pager with. */
  readonly pager: string;
}

export const MORE_WORDS: readonly MoreWords[] = [
  {
    language: "English",
    more: "load more, show more, view more, see more, load more jobs, show more jobs, view more jobs, see more jobs, more jobs, load more results, show more results, view more results, see more results, more results, load more job results, show more job results, load more positions, show more positions, load more openings, show more openings, load more vacancies, show more vacancies, next page, go to next page, view next page, show next page, load next page, next results, next page of results",
    next: "next",
    page: "page, go to page, page of",
    pager:
      "pagination, pagination navigation, pagination controls, page navigation, pager, paging, pages, page numbers, result pages, results pages, search results pages, results pagination, search pagination, search results pagination, job pagination, jobs pagination, job results pagination, job search pagination, job search results pagination, results navigation, results page navigation, search results navigation",
  },
  {
    language: "Arabic",
    more: "تحميل المزيد, عرض المزيد, إظهار المزيد, أظهر المزيد, مشاهدة المزيد, المزيد من الوظائف, عرض المزيد من الوظائف, تحميل المزيد من الوظائف, المزيد من النتائج, عرض المزيد من النتائج, تحميل المزيد من النتائج, الصفحة التالية, الانتقال إلى الصفحة التالية, انتقل إلى الصفحة التالية",
    next: "التالي, التالية",
    page: "الصفحة, صفحة, الانتقال إلى الصفحة, انتقل إلى الصفحة",
    pager: "ترقيم الصفحات, الصفحات, صفحات, صفحات النتائج, التنقل بين الصفحات",
  },
  {
    language: "Bengali",
    more: "আরও দেখুন, আরো দেখুন, আরও লোড করুন, আরো লোড করুন, আরও চাকরি দেখুন, পরবর্তী পৃষ্ঠা",
    next: "পরবর্তী",
    page: "পৃষ্ঠা",
    pager: "পেজিনেশন, পৃষ্ঠাসমূহ, পৃষ্ঠা নেভিগেশন",
  },
  {
    language: "Bulgarian",
    more: "зареди още, покажи още, виж още, още обяви, покажи още обяви, още резултати, следваща страница",
    next: "следваща, напред",
    page: "страница",
    pager: "страници, странициране, пагинация, навигация по страници",
  },
  {
    language: "Chinese",
    more: "加载更多, 載入更多, 查看更多, 显示更多, 顯示更多, 更多职位, 更多職位, 查看更多职位, 查看更多職位, 加载更多职位, 載入更多職位, 下一页, 下一頁",
    next: "下一页, 下一頁",
    page: "页, 頁, 第页, 第頁",
    pager: "分页, 分頁, 分页导航, 分頁導覽, 页码, 頁碼",
  },
  {
    language: "Croatian",
    more: "učitaj više, učitaj još, prikaži više, prikaži još, vidi više, više oglasa, prikaži više oglasa, sljedeća stranica",
    next: "sljedeća, sljedeće, dalje",
    page: "stranica",
    pager: "stranice, straničenje, paginacija, navigacija po stranicama",
  },
  {
    language: "Czech",
    more: "načíst další, načíst více, zobrazit další, zobrazit více, další nabídky, zobrazit další nabídky, další výsledky, další stránka, následující stránka",
    next: "další, následující",
    page: "stránka, strana",
    pager: "stránkování, stránky, navigace po stránkách",
  },
  {
    language: "Danish",
    more: "indlæs flere, hent flere, vis flere, vis mere, se flere, flere job, vis flere job, se flere job, flere resultater, vis flere resultater, næste side",
    next: "næste",
    page: "side, gå til side",
    pager: "sider, paginering, sideinddeling, sidenavigation",
  },
  {
    language: "Dutch",
    more: "meer laden, laad meer, meer tonen, toon meer, meer weergeven, meer bekijken, bekijk meer, meer vacatures, toon meer vacatures, laad meer vacatures, meer vacatures laden, meer vacatures tonen, meer resultaten, toon meer resultaten, volgende pagina",
    next: "volgende",
    page: "pagina, ga naar pagina",
    pager: "paginering, pagina's, paginanavigatie",
  },
  {
    language: "Estonian",
    more: "laadi veel, laadi rohkem, näita veel, näita rohkem, rohkem tööpakkumisi, järgmine leht, järgmine lehekülg",
    next: "järgmine",
    page: "leht, lehekülg",
    pager: "lehed, leheküljed, lehtede navigeerimine, lehekülgede navigeerimine",
  },
  {
    language: "Finnish",
    more: "lataa lisää, näytä lisää, näytä enemmän, lisää työpaikkoja, näytä lisää työpaikkoja, lataa lisää työpaikkoja, lisää tuloksia, näytä lisää tuloksia, seuraava sivu",
    next: "seuraava",
    page: "sivu, siirry sivulle",
    pager: "sivutus, sivut, sivunumerointi, sivunavigointi",
  },
  {
    language: "French",
    more: "charger plus, afficher plus, voir plus, plus d'offres, voir plus d'offres, afficher plus d'offres, charger plus d'offres, plus d'emplois, voir plus d'emplois, plus de résultats, voir plus de résultats, afficher plus de résultats, page suivante, aller à la page suivante",
    next: "suivant, suivante",
    page: "page, aller à la page",
    pager: "pagination, pages, pages de résultats, navigation des pages, navigation par page",
  },
  {
    language: "German",
    more: "mehr laden, mehr anzeigen, weitere laden, weitere anzeigen, mehr jobs, mehr jobs laden, mehr jobs anzeigen, weitere jobs laden, weitere jobs anzeigen, mehr stellen anzeigen, weitere stellen laden, weitere stellen anzeigen, weitere stellenangebote laden, weitere stellenangebote anzeigen, mehr ergebnisse, mehr ergebnisse anzeigen, weitere ergebnisse laden, weitere ergebnisse anzeigen, nächste seite, zur nächsten seite",
    next: "nächste, weiter",
    page: "seite, zu seite, gehe zu seite, seite von",
    pager: "seiten, seitennavigation, seitennummerierung, paginierung, pagination",
  },
  {
    language: "Greek",
    more: "φόρτωση περισσότερων, εμφάνιση περισσότερων, δείτε περισσότερα, περισσότερες θέσεις, περισσότερες θέσεις εργασίας, περισσότερα αποτελέσματα, επόμενη σελίδα",
    next: "επόμενη, επόμενο",
    page: "σελίδα",
    pager: "σελίδες, σελιδοποίηση, πλοήγηση σελίδων",
  },
  {
    language: "Hebrew",
    more: "טען עוד, טעינת עוד, הצג עוד, הצגת עוד, עוד משרות, הצג עוד משרות, טען עוד משרות, עוד תוצאות, הצג עוד תוצאות, עמוד הבא, העמוד הבא, לעמוד הבא, הדף הבא, לדף הבא",
    next: "הבא",
    page: "עמוד, דף, עבור לעמוד",
    pager: "עימוד, עמודים, דפים, ניווט בין עמודים, ניווט בין דפים",
  },
  {
    language: "Hindi",
    more: "और देखें, और दिखाएं, और दिखाएँ, और लोड करें, अधिक देखें, अधिक दिखाएं, और नौकरियां देखें, अगला पृष्ठ, अगला पेज",
    next: "अगला",
    page: "पृष्ठ, पेज",
    pager: "पृष्ठांकन, पेजिनेशन, पृष्ठ नेविगेशन",
  },
  {
    language: "Hungarian",
    more: "több betöltése, több megjelenítése, továbbiak betöltése, továbbiak megjelenítése, több állás, további állások, további állások betöltése, további találatok, következő oldal",
    next: "következő",
    page: "oldal",
    pager: "oldalak, lapozás, lapozó, oldalszámozás",
  },
  {
    language: "Indonesian",
    more: "muat lebih banyak, muat lainnya, tampilkan lebih banyak, lihat lebih banyak, lihat lainnya, lowongan lainnya, lihat lowongan lainnya, halaman berikutnya, halaman selanjutnya",
    next: "berikutnya, selanjutnya",
    page: "halaman",
    pager: "paginasi, navigasi halaman, penomoran halaman",
  },
  {
    language: "Italian",
    more: "carica altri, carica altro, mostra altri, mostra altro, mostra di più, vedi altri, vedi altro, altre offerte, carica altre offerte, mostra altre offerte, vedi altre offerte, altri annunci, mostra altri annunci, altri risultati, carica altri risultati, mostra altri risultati, pagina successiva, prossima pagina",
    next: "successiva, successivo, avanti",
    page: "pagina, vai alla pagina",
    pager: "paginazione, pagine, navigazione pagine, navigazione tra le pagine",
  },
  {
    language: "Japanese",
    more: "もっと見る, もっと表示, もっと読み込む, さらに見る, さらに表示, さらに読み込む, 求人をもっと見る, 次ページ, 次のページ, 次のページへ",
    next: "次, 次へ",
    page: "ページ, ページへ, ページ目, ページ目へ",
    pager: "ページネーション, ページナビゲーション, ページ送り, ページ一覧, ページ番号",
  },
  {
    language: "Korean",
    more: "더 보기, 더 불러오기, 공고 더 보기, 채용공고 더 보기, 결과 더 보기, 다음 페이지, 다음 페이지로 이동",
    next: "다음",
    page: "페이지, 페이지로 이동",
    pager: "페이지 매김, 페이지네이션, 페이지 탐색, 페이지 목록, 페이지 번호",
  },
  {
    language: "Latvian",
    more: "ielādēt vairāk, rādīt vairāk, skatīt vairāk, vairāk vakanču, vairāk rezultātu, nākamā lapa, nākamā lappuse",
    next: "nākamā, tālāk",
    page: "lapa, lappuse",
    pager: "lapas, lappuses, lapošana, lapu navigācija",
  },
  {
    language: "Lithuanian",
    more: "įkelti daugiau, rodyti daugiau, žiūrėti daugiau, daugiau skelbimų, rodyti daugiau skelbimų, daugiau rezultatų, kitas puslapis",
    next: "kitas, toliau",
    page: "puslapis",
    pager: "puslapiai, puslapiavimas, puslapių navigacija",
  },
  {
    language: "Malay",
    more: "muat lagi, muatkan lagi, tunjukkan lagi, papar lagi, lihat lagi, lihat lebih banyak, lebih banyak kerja, halaman seterusnya",
    next: "seterusnya",
    page: "halaman",
    pager: "penghalaman, penomboran halaman, navigasi halaman",
  },
  {
    language: "Norwegian",
    more: "last flere, last inn flere, last inn mer, vis flere, vis mer, se flere, flere stillinger, vis flere stillinger, se flere stillinger, flere resultater, vis flere resultater, neste side",
    next: "neste",
    page: "side, gå til side",
    pager: "sider, paginering, sidenavigasjon",
  },
  {
    language: "Persian",
    more: "بارگذاری بیشتر, نمایش بیشتر, مشاهده بیشتر, موارد بیشتر, آگهی های بیشتر, صفحه بعد, صفحه بعدی, رفتن به صفحه بعد",
    next: "بعد, بعدی",
    page: "صفحه",
    pager: "صفحات, صفحه بندی, شماره صفحات",
  },
  {
    language: "Polish",
    more: "załaduj więcej, wczytaj więcej, pokaż więcej, zobacz więcej, więcej ofert, pokaż więcej ofert, zobacz więcej ofert, załaduj więcej ofert, więcej wyników, pokaż więcej wyników, następna strona, przejdź do następnej strony",
    next: "następna, dalej",
    page: "strona, przejdź do strony",
    pager: "strony, stronicowanie, paginacja, nawigacja stron, nawigacja po stronach",
  },
  {
    language: "Portuguese",
    more: "carregar mais, mostrar mais, exibir mais, ver mais, mais vagas, ver mais vagas, carregar mais vagas, mostrar mais vagas, exibir mais vagas, mais resultados, ver mais resultados, carregar mais resultados, mostrar mais resultados, próxima página, página seguinte, ir para a próxima página",
    next: "próxima, próximo, seguinte",
    page: "página, ir para página, ir para a página",
    pager: "páginas, paginação, navegação de páginas, navegação por páginas",
  },
  {
    language: "Romanian",
    more: "încarcă mai multe, afișează mai multe, arată mai multe, vezi mai multe, mai multe joburi, vezi mai multe joburi, mai multe locuri de muncă, mai multe rezultate, pagina următoare",
    next: "următoarea, următorul, înainte",
    page: "pagina",
    pager: "pagini, paginare, paginație, navigare pagini",
  },
  {
    language: "Russian",
    more: "загрузить ещё, загрузить больше, показать ещё, показать больше, смотреть ещё, ещё вакансии, показать ещё вакансии, больше вакансий, показать больше вакансий, ещё результаты, следующая страница, на следующую страницу",
    next: "следующая, далее, дальше",
    page: "страница, перейти на страницу",
    pager: "страницы, пагинация, номера страниц, постраничная навигация, навигация по страницам",
  },
  {
    language: "Serbian",
    more: "учитај још, учитај више, прикажи још, прикажи више, још огласа, следећа страна, следећа страница, učitaj još, učitaj više, prikaži još, prikaži više, još oglasa, sledeća strana, sledeća stranica",
    next: "следећа, sledeća",
    page: "страна, страница, strana, stranica",
    pager:
      "странице, пагинација, навигација по страницама, stranice, paginacija, navigacija po stranicama",
  },
  {
    language: "Slovak",
    more: "načítať ďalšie, načítať viac, zobraziť ďalšie, zobraziť viac, ďalšie ponuky, zobraziť ďalšie ponuky, ďalšie výsledky, ďalšia strana, ďalšia stránka, nasledujúca strana, nasledujúca stránka",
    next: "ďalšia, nasledujúca",
    page: "strana, stránka",
    pager: "strany, stránky, stránkovanie, navigácia po stránkach",
  },
  {
    language: "Spanish",
    more: "cargar más, mostrar más, ver más, más ofertas, ver más ofertas, cargar más ofertas, mostrar más ofertas, más empleos, ver más empleos, cargar más empleos, mostrar más empleos, más resultados, ver más resultados, cargar más resultados, mostrar más resultados, página siguiente, siguiente página, ir a la página siguiente",
    next: "siguiente",
    page: "página, ir a la página",
    pager:
      "páginas, paginación, páginas de resultados, navegación de páginas, navegación por páginas",
  },
  {
    language: "Swedish",
    more: "ladda fler, ladda mer, hämta fler, visa fler, visa mer, se fler, fler jobb, visa fler jobb, se fler jobb, ladda fler jobb, fler annonser, visa fler annonser, fler resultat, visa fler resultat, nästa sida, gå till nästa sida",
    next: "nästa",
    page: "sida, gå till sida",
    pager: "sidor, paginering, sidnumrering, sidnavigering",
  },
  {
    language: "Thai",
    more: "โหลดเพิ่ม, โหลดเพิ่มเติม, แสดงเพิ่มเติม, ดูเพิ่มเติม, งานเพิ่มเติม, ดูงานเพิ่มเติม, หน้าถัดไป, ไปหน้าถัดไป",
    next: "ถัดไป, ต่อไป",
    page: "หน้า, หน้าที่, ไปหน้า, ไปที่หน้า",
    pager: "เลขหน้า, การแบ่งหน้า, การนำทางหน้า",
  },
  {
    language: "Turkish",
    more: "daha fazla yükle, daha fazla göster, daha fazla gör, daha fazlasını göster, daha fazlasını gör, daha fazla ilan, daha fazla iş ilanı, daha fazla ilan göster, daha fazla ilan yükle, daha fazla sonuç, daha fazla sonuç göster, sonraki sayfa, sonraki sayfaya git",
    next: "sonraki, ileri",
    page: "sayfa, sayfaya git, sayfasına git",
    pager: "sayfalar, sayfalama, sayfa numaraları, sayfa gezintisi",
  },
  {
    language: "Ukrainian",
    more: "завантажити ще, завантажити більше, показати ще, показати більше, дивитися ще, ще вакансії, показати ще вакансії, більше вакансій, показати більше вакансій, більше результатів, наступна сторінка, на наступну сторінку",
    next: "наступна, далі",
    page: "сторінка, перейти на сторінку",
    pager: "сторінки, пагінація, нумерація сторінок, навігація сторінками, навігація по сторінках",
  },
  {
    language: "Urdu",
    more: "مزید دیکھیں, مزید دکھائیں, مزید لوڈ کریں, مزید نوکریاں, مزید ملازمتیں, اگلا صفحہ",
    next: "اگلا, اگلی",
    page: "صفحہ",
    pager: "صفحات, صفحہ بندی",
  },
  {
    language: "Vietnamese",
    more: "tải thêm, xem thêm, hiển thị thêm, thêm việc làm, xem thêm việc làm, tải thêm việc làm, trang sau, trang tiếp, trang tiếp theo, trang kế tiếp",
    next: "sau, tiếp, tiếp theo",
    page: "trang, đến trang, đi đến trang",
    pager: "phân trang, điều hướng trang, danh sách trang",
  },
];
