// The names of the controls that show more of a list of jobs, in each language the guard has words for
// (ARCHITECTURE §4.4). A name counts only as a whole, less its numbers, so no other word stands beside
// it. Case, accents and marks make no difference (fold.ts).

interface MoreWords {
  /** The language's name in English. */
  readonly language: string;
  /** Names that say of what, as jobs, results or a page, so they count wherever they stand. */
  readonly more: string;
  /** Names that don't, as a description's unfolding has them too. They count right after a list. */
  readonly some: string;
  /** Names that do so only inside a labelled pager, as a form's step may have them too. */
  readonly next: string;
  /** What a page labels its pager with. */
  readonly pager: string;
}

export const MORE_WORDS: readonly MoreWords[] = [
  {
    language: "English",
    more: "load more jobs, show more jobs, view more jobs, see more jobs, more jobs, load more results, show more results, view more results, see more results, more results, load more job results, show more job results, load more positions, show more positions, load more openings, show more openings, load more vacancies, show more vacancies, next page, go to next page, view next page, show next page, load next page, next results, next page of results",
    some: "load more, show more, view more, see more",
    next: "next",
    pager:
      "pagination, pagination navigation, pagination controls, page navigation, pager, paging, pages, page numbers, result pages, results pages, search results pages, results pagination, search pagination, search results pagination, job pagination, jobs pagination, job results pagination, job search pagination, job search results pagination, results navigation, results page navigation, search results navigation",
  },
  {
    language: "Arabic",
    more: "المزيد من الوظائف, عرض المزيد من الوظائف, تحميل المزيد من الوظائف, المزيد من النتائج, عرض المزيد من النتائج, تحميل المزيد من النتائج, الصفحة التالية, الانتقال إلى الصفحة التالية, انتقل إلى الصفحة التالية, إظهار المزيد من الوظائف, أظهر المزيد من الوظائف, مشاهدة المزيد من الوظائف, إظهار المزيد من النتائج, أظهر المزيد من النتائج, مشاهدة المزيد من النتائج",
    some: "تحميل المزيد, عرض المزيد, إظهار المزيد, أظهر المزيد, مشاهدة المزيد",
    next: "التالي, التالية",
    pager: "ترقيم الصفحات, الصفحات, صفحات, صفحات النتائج, التنقل بين الصفحات",
  },
  {
    language: "Azerbaijani",
    more: "daha çox vakansiya, daha çox vakansiya göstər, daha çox vakansiya yüklə, daha çox iş elanı, daha çox iş elanı göstər, daha çox iş elanı yüklə, daha çox elan göstər, daha çox nəticə, daha çox nəticə göstər, növbəti səhifə, növbəti səhifəyə keç",
    some: "daha çox göstər, daha çox yüklə, daha çoxunu göstər",
    next: "növbəti, sonrakı, irəli",
    pager: "səhifələr, səhifələmə, səhifə nömrələri, səhifə naviqasiyası",
  },
  {
    language: "Bengali",
    more: "আরও চাকরি দেখুন, পরবর্তী পৃষ্ঠা, আরো চাকরি দেখুন, আরও চাকরি লোড করুন, আরো চাকরি লোড করুন",
    some: "আরও দেখুন, আরো দেখুন, আরও লোড করুন, আরো লোড করুন",
    next: "পরবর্তী",
    pager: "পেজিনেশন, পৃষ্ঠাসমূহ, পৃষ্ঠা নেভিগেশন",
  },
  {
    language: "Bulgarian",
    more: "още обяви, покажи още обяви, още резултати, следваща страница, зареди още обяви, виж още обяви",
    some: "зареди още, покажи още, виж още",
    next: "следваща, напред",
    pager: "страници, странициране, пагинация, навигация по страници",
  },
  {
    language: "Chinese",
    more: "更多职位, 更多職位, 查看更多职位, 查看更多職位, 加载更多职位, 載入更多職位, 下一页, 下一頁, 显示更多职位, 顯示更多職位",
    some: "加载更多, 載入更多, 查看更多, 显示更多, 顯示更多",
    next: "下一页, 下一頁",
    pager: "分页, 分頁, 分页导航, 分頁導覽, 页码, 頁碼",
  },
  {
    language: "Croatian",
    more: "više oglasa, prikaži više oglasa, sljedeća stranica, učitaj više oglasa, vidi više oglasa, učitaj još oglasa, prikaži još oglasa",
    some: "učitaj više, učitaj još, prikaži više, prikaži još, vidi više",
    next: "sljedeća, sljedeće, dalje",
    pager: "stranice, straničenje, paginacija, navigacija po stranicama",
  },
  {
    language: "Czech",
    more: "další nabídky, zobrazit další nabídky, další výsledky, další stránka, následující stránka, načíst další nabídky, načíst více nabídek, zobrazit více nabídek",
    some: "načíst další, načíst více, zobrazit další, zobrazit více",
    next: "další, následující",
    pager: "stránkování, stránky, navigace po stránkách",
  },
  {
    language: "Danish",
    more: "flere job, vis flere job, se flere job, flere resultater, vis flere resultater, næste side, indlæs flere job, hent flere job",
    some: "indlæs flere, hent flere, vis flere, vis mere, se flere",
    next: "næste",
    pager: "sider, paginering, sideinddeling, sidenavigation",
  },
  {
    language: "Dutch",
    more: "meer vacatures, toon meer vacatures, laad meer vacatures, meer vacatures laden, meer vacatures tonen, meer resultaten, toon meer resultaten, volgende pagina, meer vacatures weergeven, meer vacatures bekijken, bekijk meer vacatures",
    some: "meer laden, laad meer, meer tonen, toon meer, meer weergeven, meer bekijken, bekijk meer",
    next: "volgende",
    pager: "paginering, pagina's, paginanavigatie",
  },
  {
    language: "Estonian",
    more: "rohkem tööpakkumisi, järgmine leht, järgmine lehekülg, laadi veel tööpakkumisi, laadi rohkem tööpakkumisi, näita veel tööpakkumisi, näita rohkem tööpakkumisi",
    some: "laadi veel, laadi rohkem, näita veel, näita rohkem",
    next: "järgmine",
    pager: "lehed, leheküljed, lehtede navigeerimine, lehekülgede navigeerimine",
  },
  {
    language: "Finnish",
    more: "lisää työpaikkoja, näytä lisää työpaikkoja, lataa lisää työpaikkoja, lisää tuloksia, näytä lisää tuloksia, seuraava sivu",
    some: "lataa lisää, näytä lisää, näytä enemmän",
    next: "seuraava",
    pager: "sivutus, sivut, sivunumerointi, sivunavigointi",
  },
  {
    language: "French",
    more: "plus d'offres, voir plus d'offres, afficher plus d'offres, charger plus d'offres, plus d'emplois, voir plus d'emplois, plus de résultats, voir plus de résultats, afficher plus de résultats, page suivante, aller à la page suivante",
    some: "charger plus, afficher plus, voir plus",
    next: "suivant, suivante",
    pager: "pagination, pages, pages de résultats, navigation des pages, navigation par page",
  },
  {
    language: "German",
    more: "mehr jobs, mehr jobs laden, mehr jobs anzeigen, weitere jobs laden, weitere jobs anzeigen, mehr stellen anzeigen, weitere stellen laden, weitere stellen anzeigen, weitere stellenangebote laden, weitere stellenangebote anzeigen, mehr ergebnisse, mehr ergebnisse anzeigen, weitere ergebnisse laden, weitere ergebnisse anzeigen, nächste seite, zur nächsten seite",
    some: "mehr laden, mehr anzeigen, weitere laden, weitere anzeigen",
    next: "nächste, weiter",
    pager: "seiten, seitennavigation, seitennummerierung, paginierung, pagination",
  },
  {
    language: "Greek",
    more: "περισσότερες θέσεις, περισσότερες θέσεις εργασίας, περισσότερα αποτελέσματα, επόμενη σελίδα, φόρτωση περισσότερων θέσεων, εμφάνιση περισσότερων θέσεων, δείτε περισσότερες θέσεις",
    some: "φόρτωση περισσότερων, εμφάνιση περισσότερων, δείτε περισσότερα",
    next: "επόμενη, επόμενο",
    pager: "σελίδες, σελιδοποίηση, πλοήγηση σελίδων",
  },
  {
    language: "Hebrew",
    more: "עוד משרות, הצג עוד משרות, טען עוד משרות, עוד תוצאות, הצג עוד תוצאות, עמוד הבא, העמוד הבא, לעמוד הבא, הדף הבא, לדף הבא, טעינת עוד משרות, הצגת עוד משרות",
    some: "טען עוד, טעינת עוד, הצג עוד, הצגת עוד",
    next: "הבא",
    pager: "עימוד, עמודים, דפים, ניווט בין עמודים, ניווט בין דפים",
  },
  {
    language: "Hindi",
    more: "और नौकरियां देखें, अगला पृष्ठ, अगला पेज, और नौकरियां दिखाएं, और नौकरियां दिखाएँ, और नौकरियां लोड करें, अधिक नौकरियां देखें, अधिक नौकरियां दिखाएं",
    some: "और देखें, और दिखाएं, और दिखाएँ, और लोड करें, अधिक देखें, अधिक दिखाएं",
    next: "अगला",
    pager: "पृष्ठांकन, पेजिनेशन, पृष्ठ नेविगेशन",
  },
  {
    language: "Hungarian",
    more: "több állás, további állások, további állások betöltése, további találatok, következő oldal, további állások megjelenítése, több állás betöltése, több állás megjelenítése",
    some: "több betöltése, több megjelenítése, továbbiak betöltése, továbbiak megjelenítése",
    next: "következő",
    pager: "oldalak, lapozás, lapozó, oldalszámozás",
  },
  {
    language: "Indonesian",
    more: "lowongan lainnya, lihat lowongan lainnya, halaman berikutnya, halaman selanjutnya, muat lebih banyak lowongan, muat lowongan lainnya, tampilkan lebih banyak lowongan, lihat lebih banyak lowongan",
    some: "muat lebih banyak, muat lainnya, tampilkan lebih banyak, lihat lebih banyak, lihat lainnya",
    next: "berikutnya, selanjutnya",
    pager: "paginasi, navigasi halaman, penomoran halaman",
  },
  {
    language: "Italian",
    more: "altre offerte, carica altre offerte, mostra altre offerte, vedi altre offerte, altri annunci, mostra altri annunci, altri risultati, carica altri risultati, mostra altri risultati, pagina successiva, prossima pagina",
    some: "carica altri, carica altro, mostra altri, mostra altro, mostra di più, vedi altri, vedi altro",
    next: "successiva, successivo, avanti",
    pager: "paginazione, pagine, navigazione pagine, navigazione tra le pagine",
  },
  {
    language: "Japanese",
    more: "求人をもっと見る, 次ページ, 次のページ, 次のページへ, 求人をもっと表示, 求人をもっと読み込む, 求人をさらに見る, 求人をさらに表示, 求人をさらに読み込む",
    some: "もっと見る, もっと表示, もっと読み込む, さらに見る, さらに表示, さらに読み込む",
    next: "次, 次へ",
    pager: "ページネーション, ページナビゲーション, ページ送り, ページ一覧, ページ番号",
  },
  {
    language: "Korean",
    more: "공고 더 보기, 채용공고 더 보기, 결과 더 보기, 다음 페이지, 다음 페이지로 이동, 공고 더 불러오기, 채용공고 더 불러오기",
    some: "더 보기, 더 불러오기",
    next: "다음",
    pager: "페이지 매김, 페이지네이션, 페이지 탐색, 페이지 목록, 페이지 번호",
  },
  {
    language: "Latvian",
    more: "vairāk vakanču, vairāk rezultātu, nākamā lapa, nākamā lappuse, ielādēt vairāk vakanču, rādīt vairāk vakanču, skatīt vairāk vakanču",
    some: "ielādēt vairāk, rādīt vairāk, skatīt vairāk",
    next: "nākamā, tālāk",
    pager: "lapas, lappuses, lapošana, lapu navigācija",
  },
  {
    language: "Lithuanian",
    more: "daugiau skelbimų, rodyti daugiau skelbimų, daugiau rezultatų, kitas puslapis, įkelti daugiau skelbimų, žiūrėti daugiau skelbimų",
    some: "įkelti daugiau, rodyti daugiau, žiūrėti daugiau",
    next: "kitas, toliau",
    pager: "puslapiai, puslapiavimas, puslapių navigacija",
  },
  {
    language: "Malay",
    more: "lebih banyak kerja, halaman seterusnya, muat lebih banyak kerja, muatkan lebih banyak kerja, tunjukkan lebih banyak kerja, papar lebih banyak kerja, lihat lebih banyak kerja",
    some: "muat lagi, muatkan lagi, tunjukkan lagi, papar lagi, lihat lagi, lihat lebih banyak",
    next: "seterusnya",
    pager: "penghalaman, penomboran halaman, navigasi halaman",
  },
  {
    language: "Norwegian",
    more: "flere stillinger, vis flere stillinger, se flere stillinger, flere resultater, vis flere resultater, neste side, last flere stillinger, last inn flere stillinger",
    some: "last flere, last inn flere, last inn mer, vis flere, vis mer, se flere",
    next: "neste",
    pager: "sider, paginering, sidenavigasjon",
  },
  {
    language: "Persian",
    more: "آگهی های بیشتر, صفحه بعد, صفحه بعدی, رفتن به صفحه بعد, بارگذاری آگهی های بیشتر, نمایش آگهی های بیشتر, مشاهده آگهی های بیشتر",
    some: "بارگذاری بیشتر, نمایش بیشتر, مشاهده بیشتر, موارد بیشتر",
    next: "بعد, بعدی",
    pager: "صفحات, صفحه بندی, شماره صفحات",
  },
  {
    language: "Polish",
    more: "więcej ofert, pokaż więcej ofert, zobacz więcej ofert, załaduj więcej ofert, więcej wyników, pokaż więcej wyników, następna strona, przejdź do następnej strony, wczytaj więcej ofert",
    some: "załaduj więcej, wczytaj więcej, pokaż więcej, zobacz więcej",
    next: "następna, dalej",
    pager: "strony, stronicowanie, paginacja, nawigacja stron, nawigacja po stronach",
  },
  {
    language: "Portuguese",
    more: "mais vagas, ver mais vagas, carregar mais vagas, mostrar mais vagas, exibir mais vagas, mais resultados, ver mais resultados, carregar mais resultados, mostrar mais resultados, próxima página, página seguinte, ir para a próxima página",
    some: "carregar mais, mostrar mais, exibir mais, ver mais",
    next: "próxima, próximo, seguinte",
    pager: "páginas, paginação, navegação de páginas, navegação por páginas",
  },
  {
    language: "Romanian",
    more: "mai multe joburi, vezi mai multe joburi, mai multe locuri de muncă, mai multe rezultate, pagina următoare, încarcă mai multe joburi, afișează mai multe joburi, arată mai multe joburi",
    some: "încarcă mai multe, afișează mai multe, arată mai multe, vezi mai multe",
    next: "următoarea, următorul, înainte",
    pager: "pagini, paginare, paginație, navigare pagini",
  },
  {
    language: "Russian",
    more: "ещё вакансии, показать ещё вакансии, больше вакансий, показать больше вакансий, ещё результаты, следующая страница, на следующую страницу, показать ещё вакансий, загрузить ещё вакансии, загрузить ещё вакансий, загрузить больше вакансий, смотреть ещё вакансии",
    some: "загрузить ещё, загрузить больше, показать ещё, показать больше, смотреть ещё",
    next: "следующая, далее, дальше",
    pager: "страницы, пагинация, номера страниц, постраничная навигация, навигация по страницам",
  },
  {
    language: "Serbian",
    more: "још огласа, следећа страна, следећа страница, još oglasa, sledeća strana, sledeća stranica, учитај још огласа, учитај више огласа, прикажи још огласа, прикажи више огласа, učitaj još oglasa, učitaj više oglasa, prikaži još oglasa, prikaži više oglasa",
    some: "учитај још, учитај више, прикажи још, прикажи више, učitaj još, učitaj više, prikaži još, prikaži više",
    next: "следећа, sledeća",
    pager:
      "странице, пагинација, навигација по страницама, stranice, paginacija, navigacija po stranicama",
  },
  {
    language: "Slovak",
    more: "ďalšie ponuky, zobraziť ďalšie ponuky, ďalšie výsledky, ďalšia strana, ďalšia stránka, nasledujúca strana, nasledujúca stránka, načítať ďalšie ponuky, načítať viac ponúk, zobraziť viac ponúk",
    some: "načítať ďalšie, načítať viac, zobraziť ďalšie, zobraziť viac",
    next: "ďalšia, nasledujúca",
    pager: "strany, stránky, stránkovanie, navigácia po stránkach",
  },
  {
    language: "Spanish",
    more: "más ofertas, ver más ofertas, cargar más ofertas, mostrar más ofertas, más empleos, ver más empleos, cargar más empleos, mostrar más empleos, más resultados, ver más resultados, cargar más resultados, mostrar más resultados, página siguiente, siguiente página, ir a la página siguiente",
    some: "cargar más, mostrar más, ver más",
    next: "siguiente",
    pager:
      "páginas, paginación, páginas de resultados, navegación de páginas, navegación por páginas",
  },
  {
    language: "Swedish",
    more: "fler jobb, visa fler jobb, se fler jobb, ladda fler jobb, fler annonser, visa fler annonser, fler resultat, visa fler resultat, nästa sida, gå till nästa sida, hämta fler jobb",
    some: "ladda fler, ladda mer, hämta fler, visa fler, visa mer, se fler",
    next: "nästa",
    pager: "sidor, paginering, sidnumrering, sidnavigering",
  },
  {
    language: "Thai",
    more: "งานเพิ่มเติม, ดูงานเพิ่มเติม, หน้าถัดไป, ไปหน้าถัดไป, โหลดงานเพิ่มเติม, แสดงงานเพิ่มเติม",
    some: "โหลดเพิ่ม, โหลดเพิ่มเติม, แสดงเพิ่มเติม, ดูเพิ่มเติม",
    next: "ถัดไป, ต่อไป",
    pager: "เลขหน้า, การแบ่งหน้า, การนำทางหน้า",
  },
  {
    language: "Turkish",
    more: "daha fazla ilan, daha fazla iş ilanı, daha fazla ilan göster, daha fazla ilan yükle, daha fazla sonuç, daha fazla sonuç göster, sonraki sayfa, sonraki sayfaya git, daha fazla ilan gör, daha fazla iş ilanı göster, daha fazla iş ilanı yükle, daha fazla iş ilanı gör",
    some: "daha fazla yükle, daha fazla göster, daha fazla gör, daha fazlasını göster, daha fazlasını gör",
    next: "sonraki, ileri",
    pager: "sayfalar, sayfalama, sayfa numaraları, sayfa gezintisi",
  },
  {
    language: "Ukrainian",
    more: "ще вакансії, показати ще вакансії, більше вакансій, показати більше вакансій, більше результатів, наступна сторінка, на наступну сторінку, завантажити ще вакансії, завантажити більше вакансій, дивитися ще вакансії",
    some: "завантажити ще, завантажити більше, показати ще, показати більше, дивитися ще",
    next: "наступна, далі",
    pager: "сторінки, пагінація, нумерація сторінок, навігація сторінками, навігація по сторінках",
  },
  {
    language: "Urdu",
    more: "مزید نوکریاں, مزید ملازمتیں, اگلا صفحہ, مزید نوکریاں دیکھیں, مزید نوکریاں دکھائیں, مزید نوکریاں لوڈ کریں, مزید ملازمتیں دیکھیں",
    some: "مزید دیکھیں, مزید دکھائیں, مزید لوڈ کریں",
    next: "اگلا, اگلی",
    pager: "صفحات, صفحہ بندی",
  },
  {
    language: "Vietnamese",
    more: "thêm việc làm, xem thêm việc làm, tải thêm việc làm, trang sau, trang tiếp, trang tiếp theo, trang kế tiếp, hiển thị thêm việc làm",
    some: "tải thêm, xem thêm, hiển thị thêm",
    next: "sau, tiếp, tiếp theo",
    pager: "phân trang, điều hướng trang, danh sách trang",
  },
];
