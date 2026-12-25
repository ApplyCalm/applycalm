// The words that tell what a line says of the ID it names: that something is as in it, what of it,
// that it is asked for, and that it isn't (mentions.ts; ARCHITECTURE §4.4). A line for each
// language, "*" and the commas as in the language tables (languages/shape.ts). A word in more than
// one language counts in all. A change here is the owner's to read line by line (AGENTS.md, rule 28).

// Words before a document that say something is as in it.
export const AS = [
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
export const RUN_AS = [
  "与, 與, 如, 同, 和, 按, 按照, 根据, 根據, 依照",
  "ตาม, เหมือน, เหมือนกับ, ตรงกับ, ตรงตาม",
];
// The same where the language puts them after the document.
export const AS_AFTER = [
  "olduğu kimi, kimi, uyğun olaraq",
  "অনুযায়ী, অনুসারে, মতো, মত",
  "mukaan, mukaisesti, mukainen, järgi, kohaselt",
  "के अनुसार, अनुसार, जैसा, जैसे",
  "szerint, szerinti, szereplő",
  "olduğu gibi, gibi, göre, ile aynı",
  "کے مطابق, جیسا, جیسے",
];
export const RUN_AS_AFTER = [
  "と同じ, のとおり, の通り, に記載, と一致",
  "과동일, 와동일, 과같은, 와같은, 과같이, 와같이, 에기재된, 에적힌, 대로",
];

// What names all an ID says, as "details" does.
export const DETAILS = [
  "details, detail, data, information, info, particulars",
  "بيانات, البيانات, تفاصيل, التفاصيل, معلومات, المعلومات",
  "məlumat*, detal*",
  "তথ্য, বিবরণ, বিস্তারিত",
  "данни, данните, детайл*, информация, информацията, подробности",
  "podaci, podatke, podataka, podacima, detalj*, informacij*",
  "údaj*, informac*, informác*, podrobnost*",
  "oplysning*, opplysning*, uppgift*, detalje*, detaljer, informasjon*",
  "gegevens, *gegevens, informatie",
  "andme*, teave, teabe, üksikasja*",
  "tiedot, *tiedot, tietoja, *tietoja, tietosi, *tietosi",
  "détail*, données, coordonnées, renseignement*, infos",
  "daten, *daten, angaben, *angaben, informationen",
  "στοιχεία, στοιχείων, λεπτομέρειες, πληροφορίες, δεδομένα",
  "פרטי, פרטים, הפרטים, נתוני, נתונים, מידע",
  "विवरण, जानकारी, डेटा",
  "adatok, *adatok, adatai, *adatai, adatait, adatokat, *adatokat, részlet*, információ*",
  "rincian, informasi, keterangan, butiran, maklumat",
  "dati, dettagli, informazion*, estremi",
  "datus, datiem, informācij*, ziņas, rekvizīt*",
  "duomen*, informacij*",
  "اطلاعات, مشخصات, جزئیات",
  "dane, danych, danymi, szczegół*, informacj*",
  "dados, detalhe*, informaç*",
  "datele, datelor, detalii, detaliile, informați*",
  "данные, данных, данными, сведения, сведений, реквизит*, детали, информаци*, подробност*",
  "подаци, податке, података, детаљ*, информациј*",
  "datos, detalle*, información",
  "bilgi*, detay*, ayrıntı*",
  "дані, даних, даними, відомост*, реквізит*, деталі, інформаці*",
  "تفصیلات, کوائف",
  "thông tin, chi tiết, dữ liệu",
];
export const RUN_DETAILS = [
  "信息, 資訊, 资讯, 資料, 资料, 详情, 詳情, 数据, 數據, 内容, 內容",
  "情報, 詳細, データ, 事項",
  "정보, 세부, 상세, 데이터, 내역, 사항",
  "ข้อมูล, รายละเอียด",
];

// What says that a thing isn't needed or never asked for. A language with none here holds all.
// Estonian and Finnish say "ja" for "and", which is a yes in the languages around them.
export const DENIES_WITH_JA = [
  "ei küsi, ei ole vaja, pole vaja, ei ole vajalik, ei nõua, ei ole nõutav",
  "emme koskaan kysy, emme kysy, emme pyydä, emme koskaan pyydä, emme tarvitse, et tarvitse, ei tarvita, ei vaadita, ei ole tarpeen",
];
export const DENIES = [
  "never ask, never asks, do not ask, don't ask, does not ask, will not ask, won't ask, do not need, don't need, does not need, never need, need not, not needed, not required, not necessary, no need, do not require, don't require",
  "لا نطلب, لن نطلب, لا نحتاج, لا تحتاج, لا يلزم, غير مطلوب, غير مطلوبه, غير ضروري, لا حاجه",
  "tələb olunmur, lazım deyil, istəmirik, soruşmuruq, ehtiyac yoxdur",
  "প্রয়োজন নেই, লাগবে না, দরকার নেই",
  "не искаме, никога не искаме, няма да поискаме, не се изисква, не се изискват, не е необходим, не е необходима, не е необходимо, не е нужен, не е нужна, не е нужно, не са необходими, не са нужни",
  "ne tražimo, nikada ne tražimo, nikad ne tražimo, nećemo tražiti, nije potrebno, nije potreban, nije potrebna, nisu potrebni, ne trebate, ne treba",
  "nežádáme, nevyžadujeme, nepožadujeme, není potřeba, není nutný, není nutné, není třeba, nepotřebujete, nepotřebujeme, není vyžadován, není požadován, nejsou potřeba",
  "beder aldrig, beder ikke, spørger aldrig, ikke nødvendig, ikke nødvendigt, ikke påkrævet, behøver ikke, kræves ikke, har ikke brug for",
  "vragen nooit, vragen niet, niet nodig, niet vereist",
  ...DENIES_WITH_JA,
  "ne demandons jamais, ne demandons pas, ne demanderons jamais, ne vous demanderons jamais, n'avez pas besoin, n'avons pas besoin, n'est pas nécessaire, n'est pas requis, n'est pas requise, n'est pas exigé, ne sont pas nécessaires, ne sont pas requises",
  "fragen nie, fragen niemals, fragen nicht, nicht erforderlich, nicht notwendig, nicht nötig, nicht benötigt, benötigen kein, benötigen keinen, benötigen keine, brauchen kein, brauchen keinen, brauchen keine, nicht verlangt",
  "δεν ζητάμε, δεν ζητούμε, ποτέ δεν ζητάμε, δεν θα ζητήσουμε, δεν απαιτείται, δεν απαιτούνται, δεν χρειάζεται, δεν χρειάζεστε, δεν χρειαζόμαστε, δεν είναι απαραίτητο",
  "לא נבקש, איננו מבקשים, לא נדרש, לא נדרשת, אין צורך, לא צריך, אינו נדרש",
  "आवश्यक नहीं, आवश्यकता नहीं, ज़रूरत नहीं, जरूरत नहीं, नहीं मांगते, नहीं माँगते",
  "soha nem kérünk, soha nem kérjük, nem kérünk, nem kérjük, nem szükséges, nincs szükség, nem kell",
  "tidak pernah meminta, tidak akan meminta, tidak meminta, tidak diperlukan, tidak perlu, tidak membutuhkan",
  "non chiediamo, non chiederemo, non richiediamo, non è necessario, non è necessaria, non è richiesto, non è richiesta, non sono necessari, non sono richiesti, non serve, non occorre",
  "nekad neprasām, neprasām, neprasīsim, nav nepieciešams, nav nepieciešama, nav vajadzīgs, nav vajadzīga, nevajag",
  "neprašome, neprašysime, nereikia, nereikalinga, nereikalingas, nereikalaujame",
  "ber aldri, ber ikke, spør aldri, spør ikke, ikke påkrevd, trenger ikke",
  "لازم نیست, نیازی نیست, نیاز نیست, ضروری نیست",
  "nie prosimy, nigdy nie prosimy, nie poprosimy, nie wymagamy, nie jest wymagany, nie jest wymagana, nie jest wymagane, nie są wymagane, nie jest potrzebny, nie jest potrzebna, nie są potrzebne, nie potrzebujesz, nie potrzebujemy, nie trzeba",
  "não pedimos, nunca pedimos, não pediremos, nunca pediremos, não solicitamos, nunca solicitamos, não é necessário, não é necessária, não são necessários, não é exigido, não precisa, não precisamos",
  "nu cerem, nu solicităm, nu vom cere, nu este necesar, nu este necesară, nu sunt necesare, nu aveți nevoie, nu avem nevoie, nu este nevoie",
  "не просим, никогда не просим, не запрашиваем, не спрашиваем, не требуем, не требуется, не требуются, не нужен, не нужна, не нужно, не нужны, не понадобится, не понадобятся",
  "не тражимо, никада не тражимо, нећемо тражити, није потребно, није потребан, није потребна, нису потребни, не треба",
  "nežiadame, nevyžadujeme, nepožadujeme, nie je potrebný, nie je potrebné, nie je potrebná, nie sú potrebné, nepotrebujete, nepotrebujeme, netreba, nie je nutné",
  "no pedimos, nunca pedimos, no solicitamos, nunca solicitamos, no pediremos, nunca pediremos, nunca le pediremos, nunca te pediremos, no es necesario, no es necesaria, no son necesarios, no se requiere, no se necesita, no necesita, no necesitas, no necesitamos, no hace falta",
  "ber aldrig, ber inte, frågar aldrig, frågar inte, behövs inte, krävs inte, inte nödvändigt, behöver inte",
  "istemeyiz, istemiyoruz, gerekli değil, gerekli değildir, gerekmez, gerekmiyor, ihtiyacınız yok, gerek yok",
  "не просимо, ніколи не просимо, не запитуємо, не вимагаємо, не вимагається, не потрібен, не потрібна, не потрібно, не потрібні, не знадобиться",
  "ضرورت نہیں, درکار نہیں, نہیں مانگتے",
  "không bao giờ yêu cầu, không yêu cầu, không cần",
];
export const RUN_DENIES = [
  "不需要, 不需, 无需, 無需, 不要求, 不会要求, 不會要求, 不必, 不索取",
  "不要です, 不要。, 必要ありません, 必要はありません, お聞きしません, 求めません, お尋ねしません",
  "필요하지 않, 필요 없, 불필요, 요구하지 않, 묻지 않",
];

// What asks a person to write something.
export const ASKS = [
  "please, enter, type, provide, give, fill, complete, write, add, submit, state, specify, supply, indicate",
  "يرجى, الرجاء, رجاء, ادخل, ادخال, اكتب, كتابه, املا, تعبئه, قدم, تقديم, حدد",
  "zəhmət olmasa, daxil edin, yazın, qeyd edin, doldurun, göstərin",
  "অনুগ্রহ, লিখুন, দিন, প্রদান করুন, পূরণ করুন",
  "въведете, моля, посочете, попълнете, напишете, впишете",
  "unesite, upišite, molimo, navedite, ispunite, popunite, napišite",
  "zadejte, prosím, vyplňte, uveďte, napište, doplňte, zadajte, napíšte",
  "angiv, indtast, skriv, venligst, udfyld, oplys, oppgi, fyll, vennligst, ange, vänligen, uppge",
  "vul, voer, geef, vermeld, noteer, alstublieft, aub",
  "palun, sisesta, sisestage, kirjuta, kirjutage, täida, täitke, märkige",
  "anna, syötä, kirjoita, täytä, ilmoita, ole hyvä",
  "veuillez, saisir, saisissez, indiquer, indiquez, entrez, renseigner, renseignez, remplir, remplissez, fournir, fournissez, complétez, merci de",
  "bitte, eingeben, geben, angeben, tragen, eintragen, ausfüllen, füllen, nennen",
  "εισάγετε, συμπληρώστε, παρακαλώ, δώστε, γράψτε, αναφέρετε",
  "נא, אנא, להזין, הזן, הזינו, הקלד, הקלידו, מלא, מלאו, למלא, רשום, ציין",
  "कृपया, दर्ज, भरें, लिखें, बताएं, प्रदान करें",
  "adja, add, adjon, írja, töltse",
  "masukkan, isi, silakan, mohon, lengkapi, tulis, berikan, sila, nyatakan, lengkapkan",
  "inserisci, inserire, inserisca, indicare, indica, indichi, compila, compilare, compili, fornire, fornisci, scrivi, per favore",
  "lūdzu, ievadiet, ievadi, norādiet, aizpildiet, ierakstiet",
  "prašome, įveskite, nurodykite, užpildykite, įrašykite",
  "لطفا, وارد, بنویسید, تکمیل, پر کنید",
  "podaj, wpisz, proszę, podać, wpisać, uzupełnij, wypełnij",
  "digite, informe, insira, introduza, indique, preencha, escreva, forneça, por favor",
  "introduceți, introdu, completați, vă rugăm, indicați, scrieți, furnizați",
  "введите, укажите, пожалуйста, заполните, впишите, напишите, внесите",
  "унесите, упишите, молимо, наведите, попуните",
  "introduzca, introduce, ingrese, ingresa, escriba, escribe, rellene, proporcione, facilite",
  "lütfen, giriniz, girin, yazınız, yazın, doldurun, doldurunuz, belirtin, belirtiniz",
  "введіть, вкажіть, будь ласка, заповніть, впишіть, напишіть, зазначте",
  "براہ کرم, درج, لکھیں, فراہم",
  "vui lòng, nhập, điền, ghi, cung cấp, viết",
];
export const RUN_ASKS = [
  "请, 請, 输入, 輸入, 填写, 填寫, 提供",
  "入力, 記入, ください, 下さい",
  "입력, 기입, 작성, 하세요, 해주세요, 주세요, 하십시오",
  "กรุณา, กรอก, ระบุ, โปรด, ใส่, ป้อน",
];

// What bounds a denial, so the rest of the sentence may ask after all.
export const BOUNDS = [
  "need to, needed to, required to, necessary to, if, but, unless, only, except, until, unlike, otherwise, instead, however, when, apart, without",
  "اذا, لكن, ولكن, بل, الا, فقط, ما لم, سوى, عند",
  "əgər, amma, lakin, ancaq, yalnız, başqa",
  "যদি, কিন্তু, তবে, শুধু, শুধুমাত্র, ছাড়া",
  "ако, но, ала, освен, само, когато",
  "ali, nego, osim, samo, već, kada, али, него, осим, само, већ, када",
  "pokud, ale, kromě, pouze, jen, jestliže, pokiaľ, ak, okrem, iba, len, keď, když",
  "hvis, men, medmindre, med mindre, kun, undtagen, når, dersom, bare, unntatt, om du, om ni, endast, bara, utom, förutom",
  "als, maar, tenzij, alleen, behalve, indien, wanneer, slechts",
  "kui, aga, kuid, ainult, vaid, välja arvatud",
  "jos, mutta, ellei, vain, paitsi, kun, ainoastaan, vaan",
  "si, mais, sauf, seulement, uniquement, excepté, lorsque, quand, sinon",
  "wenn, falls, aber, sondern, außer, nur, sofern, jedoch, es sei denn",
  "αν, εάν, αλλά, εκτός, μόνο, όταν, παρά",
  "אם, אבל, אלא, רק, למעט, כאשר",
  "यदि, अगर, लेकिन, परंतु, केवल, सिर्फ, बल्कि, जब",
  "hanem, csak, kivéve, csupán, amennyiben, ha nem, ha ön",
  "jika, kalau, tetapi, tapi, hanya, kecuali, bila, apabila, melainkan, namun",
  "ma, tranne, solo, soltanto, eccetto, salvo, bensì, quando, se non, se hai, se ha, se il, se la",
  "ja jums, bet, tikai, izņemot, kad",
  "jei, jeigu, tik, išskyrus, kai",
  "اگر, اما, ولی, مگر, بلکه, جز",
  "jeśli, jeżeli, lecz, tylko, chyba, oprócz, gdy, wyłącznie",
  "mas, exceto, apenas, somente, só, se você, se não, se o, se a",
  "dacă, dar, ci, doar, numai, excepția, când, decât",
  "если, кроме, только, когда, лишь",
  "pero, excepto, sólo, sino, únicamente, cuando",
  "eğer, ama, fakat, sadece, yalnızca, hariç, dışında, yoksa, ise",
  "якщо, крім, лише, тільки, коли, хіба",
  "لیکن, صرف, بلکہ, جب",
  "nếu, nhưng, trừ, chỉ, khi",
];
export const RUN_BOUNDS = [
  "如果, 但, 除非, 除了, 只, 仅, 僅, 若, 而是, 否则, 否則",
  "場合, ただし, 但し, のみ, だけ, 以外, なら, れば",
  "경우, 하지만, 지만, 제외",
];

// The articles and the short words for whose a thing is that stand before a document and say nothing
// more of it. "Your" and its like are with the words of asking (languages/shape.ts).
export const OWNERS = [
  "a, an, any, the, of, or, nor, his, her, their",
  "el, la, los, las, un, una, su, sus, tu, tus, de, del, ni, o",
  "o, a, os, as, um, uma, seu, sua, seus, suas, do, da, dos, das, nem, ou",
  "il, lo, i, gli, le, l, uno, suo, sua, tuo, tua, di, della, né",
  "le, les, une, votre, vos, ton, ta, tes, du, des, ou",
  "der, die, das, den, dem, des, ein, eine, einen, kein, keine, keinen, ihr, ihre, ihren, dein, deine, deinen, oder",
  "de, het, een, uw, je, jouw, geen, of",
  "en, et, ett, din, dit, ditt, dine, dina, deres, eller",
  "ο, η, το, οι, τα, τον, την, του, της, των, ένα, μια, σας, σου",
  "हम, हमें, कोई, आपका, आपके, आपकी, या",
  "az, egy",
  "ваш, ваша, ваше, ваши, або, или",
];

// In a language that puts no spaces between words, a sentence that denies a document may hold these
// beside it. Each list has a line for Chinese, Japanese and Korean.
export const RUN_JOINS = [
  "和, 与, 與, 及, 以及, 或",
  "と, や, および, 及び, または, かつ",
  "과, 와, 및, 나, 이나, 또는, 하고",
];
// The documents the guard leaves to the agent.
export const RUN_VISAS = ["签证, 簽證", "ビザ, 査証", "비자"];
// What says nothing more of a document: whose it is, a copy of it, its number, and the end of a longer
// name for it, as "証" is.
export const RUN_BESIDE = [
  "的, 您的, 您, 你的, 均, 都, 也, 号码, 號碼, 复印件, 複印件, 影印件, 影本, 副本, 扫描件, 掃描件",
  "の, も, は, を, が, 番号, コピー, 写し, 証, 明書, 証明書, カード, 在留, 提出, 提示",
  "은, 는, 이, 가, 을, 를, 도, 의, 번호, 사본, 복사본, 스캔본, 증, 제출, 제시",
];
// Who says that they need none.
export const RUN_WHO = [
  "我们, 我們, 本公司, 现阶段, 現階段, 目前, 此职位, 此職位, 该职位, 該職位, 本职位, 本職位",
  "当社は, 当社では, 弊社は, 弊社では, 私たちは, 応募に, 応募には",
  "저희는, 당사는, 우리는",
];
// Handing one in, which counts only right after the denial, and the endings of a denial.
export const RUN_HANDS_IN = ["提交, 上传, 上傳, 出示, 携带, 攜帶"];
export const RUN_ENDINGS = ["습니다, 합니다, 아요, 어요"];
