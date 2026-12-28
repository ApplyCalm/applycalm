// More words that keep a question of a form apart from the same words of another form, by subject and
// in each language of own-question-words.ts, where the rules of the words are. Every subject here has
// an answer that can be true for one employer and false for the next, or that the app never spreads.

export interface OwnSubjects {
  /** The right to work, which hangs on the country of the job. */
  readonly permit: string;
  /** Where the person works, lives or can go, whatever the place is called. */
  readonly place: string;
  /** What is written for one employer: a letter, a reason, how the person found the job. */
  readonly letter: string;
}

export const OWN_SUBJECTS: Readonly<Record<string, OwnSubjects>> = {
  en: {
    permit:
      "work permit, permit, =visa, =visas, sponsor, work authori, authoriz, authoris, eligib, righ, legally, legal status, allowed to work, entitled to work, immigration, green card, residen",
    place:
      "work in, work from, work at, work on, work out of, work near, work remote, work abroad, work there, work any, working in, working from, working at, working on, working remote, work site, worksite, onsite, on site, in person, in office, remote, hybrid, work location, city, cities, town, =country, =countries, county, region, postcode, postal, =zip, home address, your address, current address, street address, =where, located, location, =live, =lives, =living, =move, =moving, travel to",
    letter:
      "cover letter, covering letter, motivat, =why, =fit, ideal candidate, suitable, suited, attracts you, attracted you, interests you, interested in, excites, appeal, find out, found out, learn of, learn about, learned of, learned about, learnt of, learnt about, come across, came across, =source, personal statement, statement of, message to, note to, anything else, additional information, further information",
  },
  ar: {
    permit:
      "تصريح, تأشيرة, فيزا, كفالة, كفيل, إقامة, مصرح, مخول, يحق لك, حق في العمل, حق العمل, قانوني, قانونا, مسموح, مؤهل للعمل, رخصة عمل, إذن عمل",
    place:
      "عمل في, عمل من, عمل عن, تعمل من, تعمل عن, دوام في, دوام من, تداوم, حضور, تواجد, عن بعد, هجين, ميداني, مدينة, مدينتك, مدن, دولة, دول, بلد, بلدك, محافظة, منطقة, عنوانك, عنوان السكن, سكن, مقيم, تقيم, تعيش, مكان, موقعك, رمز بريدي, أين",
    letter:
      "خطاب, رسالة, دافع, دوافع, حافز, يحفزك, لماذا, يجذبك, جذبك, يعجبك, مناسب ل, مناسبا ل, الشخص المناسب, المرشح المناسب, اكتشفت, وجدت, وصلت إلى, مصدر, معلومات إضافية, شيء آخر, كيف عرفت",
  },
  az: {
    permit: "viza, icazə, sponsor, hüququ, qanuni",
    place:
      "işləyə, işləmə, uzaqdan, məsafədən, hibrid, şəhər, ölkə, ünvan, yaşayır, yaşadığ, harada, haradan, region",
    letter:
      "=niyə, nə üçün, motivasiya, məktub, uyğun, maraqland, öyrən, tapdınız, tapmısınız, əlavə məlumat",
  },
  bn: {
    permit: "ভিসা, পারমিট, স্পনসর, অনুমতি, অনুমোদ, অধিকার, বৈধ",
    place: "কাজ কর, শহর, দেশ, ঠিকানা, কোথায়, দূর থেকে, রিমোট, হাইব্রিড, অবস্থান, এলাকা, জেলা, থাকেন",
    letter: "কেন, চিঠি, কভার লেটার, অনুপ্রে, উপযুক্ত, জানতে পার, জেনেছ, খুঁজে, আগ্রহ, আকৃষ্ট, অতিরিক্ত তথ্য",
  },
  bg: {
    permit:
      "виза, визи, разрешение, разрешително, спонсор, право да работ, право на работа, пребиваване, законно",
    place:
      "работите, работя, работа в, работа от, дистанцион, хибрид, присъств, =град, =градове, =града, държав, страна, адрес, живеете, къде, местоживеене, област, пощенск",
    letter:
      "=защо, мотивац, мотивира, писмо, подходящ, привлич, привлече, интересува, намерихте, открихте, източник, допълнителна информация",
  },
  zh: {
    permit:
      "签证, 簽證, 工作许可, 工作許可, 工作签, 就业许可, 担保, 擔保, 合法, 工作资格, 工作資格, 居留, 永久居民, 绿卡, 綠卡, 有权, 有權",
    place:
      "能在, 可以在, 愿意在, 願意在, 能否在, 在哪, 哪里, 哪裡, 远程, 遠程, 遠端, 在家, 现场, 現場, 混合办公, 城市, 国家, 國家, 地点, 地點, 地址, 地区, 地區, 所在地, 邮编, 郵編, 户籍, 戶籍, 户口, 籍贯, 籍貫, 工作地, 现居, 現居",
    letter:
      "为什么, 為什麼, 为何, 為何, 求职信, 求職信, 自荐信, 自薦信, 动机, 動機, 合适, 合適, 适合, 適合, 吸引, 兴趣, 興趣, 了解到, 渠道, 补充信息, 其他信息, 理由, 原因",
  },
  hr: {
    permit:
      "=viza, =vizu, =vize, radna dozvol, radnu dozvol, radne dozvol, dozvola za, dozvolu za, boravak, boraviš, sponzor, pravo na rad, zakonit, ovlašten",
    place:
      "raditi, radite, rad od kuće, daljin, hibridn, na licu mjesta, =grad, =gradu, =grada, =gradovi, držav, =zemlja, zemlji, adres, živite, stanujete, =gdje, mjesto, mjestu, županij, poštansk, lokacij",
    letter:
      "=zašto, motivacij, motivira, pismo, prikladn, pogodn, privlač, privuklo, zanima, pronašli, otkrili, =izvor, dodatne informacije",
  },
  cs: {
    permit:
      "vízum, víza, pracovní povolení, povolení k, sponzor, oprávněn, právo pracovat, pobyt, legálně",
    place:
      "pracovat, na dálku, vzdáleně, hybridn, na místě, z domova, město, městě, města, země, zemi, =stát, státě, adres, bydlí, bydliš, žijete, =kde, lokalit, region, =psč, =kraj, =kraji",
    letter:
      "=proč, motivač, motivuje, dopis, vhodn, zaujal, láká, zajímá, =našel, =našli, zdroj, doplňující informace",
  },
  da: {
    permit:
      "visum, arbejdstilladelse, opholdstilladelse, tilladelse, sponsor, ret til at arbejde, lovligt, opholdsgrundlag",
    place:
      "arbejde i, arbejde fra, arbejde på, arbejde hjemme, hjemmefra, fjernarbejde, hybrid, fremmøde, hvilken by, =byen, =land, =landet, adresse, =bor, bopæl, bosat, hvor bor, hvor i, hvor vil, postnummer, region",
    letter:
      "=hvorfor, motivation, motiver, =brev, følgebrev, egnet, passer, tiltræk, tiltrak, interesser, fandt du, fundet, kilde, yderligere oplysninger",
  },
  nl: {
    permit:
      "visum, werkvergunning, vergunning, verblijf, sponsor, gerechtigd, wettelijk, recht om te werken, toestemming om",
    place:
      "=werken, op locatie, op afstand, thuiswerk, hybride, =stad, plaats, woonplaats, =land, =landen, adres, =woont, =woon, =wonen, woonachtig, =waar, postcode, regio, provincie",
    letter:
      "=waarom, motivat, motiveert, =brief, geschikt, aantrek, aangetrokken, spreekt je aan, spreekt u aan, interesse, gevonden, =vond, =bron, aanvullende informatie",
  },
  et: {
    permit:
      "viisa, tööluba, töölub, elamislub, elamisõigus, =luba, sponsor, õigus töötada, seaduslik",
    place:
      "töötada, töötama, kaugtöö, hübriid, kohapeal, =linn, linnas, =riik, riigis, maakond, aadress, elate, elukoht, =kus, postiindeks, asukoht",
    letter:
      "=miks, motivatsioon, motiveeri, kaaskir, =kiri, sobiv, sobite, sobid, huvita, köida, leidsite, leidsid, allikas, lisainfo",
  },
  fi: {
    permit:
      "viisum, työlup, työluv, oleskelulup, oleskeluluv, =lupa, sponsor, oikeus työsk, oikeutta työsk, laillisesti",
    place:
      "työskennel, työskentel, tehdä töitä, etätyö, etänä, hybridi, paikan päällä, lähityö, kaupunki, kaupungi, =maa, maassa, osoite, osoittees, =asut, =asutte, =asua, asuinp, kotipaik, =missä, =mistä, =mihin, sijain, postinumero, paikkakun, alue",
    letter:
      "=miksi, motivaatio, motivoi, saatekirj, =kirje, sovellu, soveltuva, sopiva, kiinnosta, houkutt, löysit, lähde, lisätieto",
  },
  fr: {
    permit:
      "=visa, =visas, permis de travail, permis de séjour, titre de séjour, autorisation de travail, autorisé, autorisation, parrain, sponsor, droit de travailler, droit au travail, légalement, séjour",
    place:
      "travailler, travaillez, télétravail, distance, hybride, présentiel, sur site, sur place, =ville, =villes, =pays, adresse, habiter, habitation, résid, vivre, demeurez, =où, =lieu, domicile, région, département, code postal, localisation, localité",
    letter:
      "=pourquoi, motiv, lettre, bon candidat, bonne personne, correspond, profil idéal, attir, intéress, découvert, trouvé, appris l, appris par, =source, informations complémentaires, autre chose",
  },
  de: {
    permit:
      "visum, =visa, arbeitserlaubnis, arbeitsgenehmigung, aufenthalt, genehmigung, erlaubnis, sponsor, berechtigt, arbeitsberechtig, recht zu arbeiten, befugt, =legal",
    place:
      "=arbeiten, vor ort, homeoffice, home office, remote, hybrid, präsenz, =stadt, =ort, wohnort, =land, =länder, adresse, anschrift, wohnhaft, wohnsitz, wohnung, =wo, region, bundesland, postleitzahl, =plz, =leben, =lebst, ansässig, einsatzort, arbeitsort",
    letter:
      "anschreiben, =warum, =wieso, =weshalb, motivation, motivier, begleitschreiben, geeignet, passen sie, passt du, passend, =reizt, reizen, interess, gefunden, =erfahren, welche quelle, welcher quelle, weitere informationen, zusätzliche informationen",
  },
  el: {
    permit:
      "βίζα, άδεια εργασίας, άδεια παραμονής, άδεια διαμονής, χορηγ, δικαίωμα εργασ, δικαίωμα να εργ, νόμιμα, εξουσιοδοτ",
    place:
      "εργαστ, εργάζ, εργασία από, εργασία σ, δουλέψ, δουλεύ, τηλεργασ, αποστάσεως, υβριδικ, δια ζώσης, πόλη, πόλεις, χώρα, χώρες, διεύθυνσ, διαμέν, διαμον, κατοικ, =πού, ζείτε, περιοχ, τόπο, ταχυδρομικ, τοποθεσ",
    letter:
      "=γιατί, κίνητρ, συνοδευτική, επιστολή, κατάλληλ, ελκύ, προσελκ, ενδιαφέρ, βρήκατε, πηγή, επιπλέον πληροφορ, πρόσθετες πληροφορ",
  },
  he: {
    permit:
      "ויזה, אשרת, אשרה, היתר, רישיון עבודה, חסות, זכאי, רשאי, מורשה, תושב, תושבות, מעמד חוקי, חוקי",
    place:
      "לעבוד, עובד ב, עבודה ב, עבודה מ, מרחוק, מהבית, היברידי, עיר, ערים, מדינה, ארץ, כתובת, מגורים, גר, גרה, איפה, היכן, מאיפה, אזור, מיקום, נוכחות, מיקוד",
    letter:
      "למה, מדוע, מכתב, מוטיבציה, מניע, מתאים, מתאימה, מושך, משך אותך, מעניין, מצאת, גילית, נודע, מקור, מידע נוסף",
  },
  hi: {
    permit: "वीज़ा, वीजा, परमिट, प्रायोजन, प्रायोजक, स्पॉन्सर, अनुमति, अधिकार, अधिकृत, कानूनी",
    place:
      "काम कर, में काम, से काम, दूरस्थ, रिमोट, हाइब्रिड, शहर, देश, पता, पते, कहाँ, कहां, निवास, रहती, स्थान, राज्य, जिला, पिन कोड",
    letter: "क्यों, कवर लेटर, पत्र, प्रेरणा, प्रेरित, उपयुक्त, आकर्षित, रुचि, स्रोत, कैसे मिला, अतिरिक्त जानकारी",
  },
  hu: {
    permit:
      "vízum, munkavállalási engedély, engedély, szponzor, jogosult, tartózkodási, munkavállalási jog, legálisan",
    place:
      "dolgoz, távmunka, távoli munka, hibrid, helyszín, otthonról, =város, városban, városa, =ország, országban, országa, =cím, =címe, lakcím, lakóhely, =lakik, =hol, =honnan, =hová, régió, megye, irányítószám, település",
    letter:
      "=miért, motivác, motivál, =levél, kísérőlevél, alkalmas, megfelel, vonz, érdekel, érdekli, =talált, =találta, forrás, egyéb információ, további információ",
  },
  id: {
    permit:
      "=visa, izin kerja, izin tinggal, =izin, sponsor, berhak, hak untuk bekerja, hak bekerja, diizinkan",
    place:
      "bekerja, kerja jarak, jarak jauh, kerja dari, hibrida, =kota, =negara, alamat, tinggal, domisili, di mana, dimana, lokasi, provinsi, kode pos, wilayah",
    letter:
      "=mengapa, =kenapa, motivasi, =surat, cocok, sesuai, tertarik, menarik, menemukan, sumber, informasi tambahan",
  },
  it: {
    permit:
      "=visto, permesso di lavoro, permesso di soggiorno, soggiorno, sponsor, autorizza, diritto di lavor, diritto a lavor, diritto al lavoro, legalmente",
    place:
      "lavorare, =lavora, remoto, smart working, ibrid, in presenza, in loco, =città, =paese, =paesi, indirizzo, =vivi, residen, =risiede, =risiedi, abitazione, domicilio, =dove, luogo, regione, provincia, =cap, località",
    letter:
      "=perché, motiva, lettera, =adatto, =adatta, attira, attrae, attratt, interessa, interesse, trovato, scoperto, saputo, venuto a conoscenza, venuta a conoscenza, =fonte, informazioni aggiuntive, altro da aggiungere",
  },
  ja: {
    permit: "ビザ, 査証, 就労, 在留, 永住, スポンサー, 労働許可, 働く資格, 資格外活動",
    place:
      "で働, に勤, で仕事, 出社, リモート, 在宅, テレワーク, ハイブリッド, 現場, 都市, 市区町村, 都道府県, どの国, 国名, 住所, 居住, どこ, 場所, 郵便番号, 勤務先, 所在地, 最寄, エリア, 地域",
    letter:
      "なぜ, 理由, 動機, カバーレター, 送付状, 手紙, 自己pr, 適して, 適任, 惹か, 魅力, 興味, きっかけ, 見つけ, 情報源, その他, 補足",
  },
  ko: {
    permit:
      "비자, 사증, 취업 허가, 취업허가, 노동 허가, 노동허가, 체류, 영주권, 스폰서, 후원, 취업 자격, 일할 권리, 합법",
    place:
      "에서 근무, 에서 일, 재택, 원격, 하이브리드, 현장, 출근, 도시, 국가, 나라, 주소, 지역, 어디, 사는 곳, 우편번호, 위치",
    letter:
      "왜, 이유, 동기, 자기소개서, 커버레터, 커버 레터, 편지, 적합, 매력, 관심, 찾으, 경로, 출처, 추가 정보, 기타",
  },
  lv: {
    permit:
      "=vīza, =vīzu, =vīzas, darba atļauj, uzturēšan, atļauj, sponsor, tiesības strādāt, tiesīg, likumīg",
    place:
      "strādāt, strādājat, attālināt, hibrīd, klātien, pilsēt, =valsts, =valstī, adres, dzīvo, =kur, =kurā, reģion, pasta indeks, novad, atrašanās",
    letter:
      "=kāpēc, kādēļ, motivāc, motivē, vēstul, piemērot, atbilst, interes, piesaist, atradāt, =avots, papildu informāc",
  },
  lt: {
    permit:
      "=viza, =vizos, =vizą, leidim, leidžia, teisė dirbti, teisę dirbti, sponsor, rėmim, teisėt",
    place:
      "dirbti, dirbate, nuotolin, hibridin, vietoje, miest, =šalis, šaly, =šalies, adres, gyvenate, gyventi, gyvenam, =kur, =kurioje, region, pašto kod, vietov",
    letter:
      "=kodėl, motyvac, motyvuo, laišk, tinkam, tinkat, domina, sudomin, traukia, radote, šaltin, papildoma informac",
  },
  ms: {
    permit:
      "=visa, permit, penaja, berhak, hak untuk bekerja, dibenarkan bekerja, kebenaran bekerja, =sah",
    place:
      "bekerja, jarak jauh, dari rumah, hibrid, bandar, =negara, =negeri, alamat, tinggal, menetap, di mana, lokasi, poskod, daerah, wilayah",
    letter:
      "=mengapa, =kenapa, motivasi, =surat, sesuai, menarik, tertarik, menemui, sumber, maklumat tambahan",
  },
  no: {
    permit:
      "visum, arbeidstillatelse, oppholdstillatelse, tillatelse, sponsor, rett til å arbeide, rett til å jobbe, lovlig",
    place:
      "arbeide i, arbeide fra, arbeide på, jobbe i, jobbe fra, jobbe på, jobbe hjemme, hjemmekontor, fjernarbeid, hybrid, oppmøte, hvilken by, =byen, =land, =landet, adresse, =bor, bosatt, bosted, hvor bor, hvor i, hvor vil, postnummer, =kommune, =fylke, region",
    letter:
      "=hvorfor, motivasjon, motiver, =brev, søknadsbrev, egnet, passer, tiltrekk, interesser, fant du, funnet, kilde, tilleggsinformasjon",
  },
  fa: {
    permit: "ویزا, روادید, اجازه کار, مجوز, اسپانسر, حمایت, حق کار, مجاز, اقامت, قانونی",
    place:
      "کار کن, کار کردن, دورکاری, از راه دور, ترکیبی, حضوری, در شهر, کدام شهر, چه شهر, شهر محل, شهر شما, کشور, آدرس, نشانی, کجا, محل, استان, منطقه, کد پستی, سکونت",
    letter:
      "چرا, انگیزه, نامه, معرفی نامه, مناسب این, جذب, علاقه, پیدا کرد, منبع, توضیحات بیشتر, اطلاعات تکمیلی",
  },
  pl: {
    permit:
      "=wiza, =wizy, =wizę, zezwoleni, pozwoleni, sponsor, uprawnion, prawo do pracy, prawo pracować, pobyt, legalnie",
    place:
      "pracować, zdaln, hybrydow, stacjonarn, na miejscu, =miasto, miasta, mieście, =kraj, =kraju, =kraje, adres, zamieszk, =gdzie, =skąd, =dokąd, lokalizac, miejscowoś, województw, kod pocztow, region",
    letter:
      "=dlaczego, =czemu, motyw, odpowiedni, pasuje, przyciąg, interesuj, zainteresow, znalaz, źródł, dodatkowe informac",
  },
  pt: {
    permit:
      "=visto, autorização, autorizad, permissão, patrocín, direito de trabalhar, direito a trabalhar, legalmente, residência",
    place:
      "trabalhar, remot, teletrabalho, híbrid, presencial, no local, =cidade, =cidades, =país, =países, endereço, morada, =moras, morar, viver, residen, =onde, localização, localidade, região, =cep, código postal, bairro",
    letter:
      "por que, =porque, =porquê, por quê, motiva, carta de apres, carta de motiv, adequad, ideal para, atrai, interessa, interesse, encontrou, descobriu, =fonte, informações adicionais, algo mais",
  },
  ro: {
    permit:
      "=viză, =viza, =vize, permis de muncă, permis de ședere, ședere, sponsor, autorizat, autorizație, drept de muncă, dreptul de a, legal",
    place:
      "lucra, lucrez, munci în, distanță, telemunc, remote, hibrid, la sediu, oraș, =țara, țară, țări, adres, locuie, domicili, reședinț, =unde, localitate, județ, regiun, cod poștal, trăi",
    letter:
      "=de ce, motiva, scrisoare, potrivit, atrage, atras, interesea, interesat, găsit, descoperit, =sursă, =sursa, informații suplimentare, altceva",
  },
  ru: {
    permit:
      "=виза, =визу, =визы, визов, разрешени, спонсор, право на работу, права на работу, право работать, =внж, вид на жительство, вида на жительство, легально, законно, =патент",
    place:
      "работать, удаленн, удалённ, дистанционн, гибридн, на месте, =город, города, городе, =страна, страны, стране, страну, адрес, =жить, место жительства, =где, =откуда, =куда, регион, индекс, местополож",
    letter:
      "=почему, =зачем, мотив, сопроводит, письм, подход, привлек, интерес, нашли, источник, дополнительн, что то еще, что то ещё",
  },
  sr: {
    permit:
      "=виза, =визу, =визе, радна дозвол, радну дозвол, дозволу за, дозвола за, боравак, боравиш, спонзор, право на рад, =viza, =vizu, =vize, radna dozvol, radnu dozvol, dozvolu za, dozvola za, boravak, boraviš, sponzor, pravo na rad",
    place:
      "радити, радите, рад од куће, даљин, хибридн, =град, =граду, =града, држав, =земља, земљи, адрес, живите, станујете, =где, место, општин, поштанск, локациј, raditi, radite, rad od kuće, daljin, hibridn, =gradu, =grada, držav, =zemlja, zemlji, adres, živite, stanujete, =gde, mesto, opštin, poštansk, lokacij",
    letter:
      "=зашто, мотивац, писмо, погодн, одговара, привлач, привукло, занима, пронашли, =извор, додатне информац, =zašto, motivac, pismo, pogodn, odgovara, privlač, privuklo, zanima, pronašli, =izvor, dodatne informac",
  },
  sk: {
    permit:
      "vízum, víza, pracovné povolen, povoleni, sponzor, oprávnen, právo pracovať, pobyt, legálne",
    place:
      "pracovať, na diaľku, vzdialen, hybridn, na mieste, z domu, mesto, meste, mesta, krajin, =štát, =štáte, adres, býva, bydlisk, žijete, =kde, lokalit, región, =psč",
    letter:
      "=prečo, motivač, motivuje, vhodn, zaujal, láka, zaujíma, =našli, zdroj, doplňujúce inform",
  },
  es: {
    permit:
      "=visa, =visas, visado, permiso de trabajo, permiso de residencia, autorización, autorizad, patrocin, derecho a trabajar, legalmente",
    place:
      "trabajar, remot, teletrabaj, híbrid, presencial, =ciudad, ciudades, =país, =países, dirección, domicilio, =vivir, residen, =dónde, =donde, ubicad, ubicación, localidad, región, provincia, municipio, código postal, lugar",
    letter:
      "por qué, =porqué, motiva, carta de present, carta de motiv, adecuad, ideal para, atrae, interesa, interés, encontró, encontraste, supo, supiste, descubri, =fuente, información adicional, algo más",
  },
  sv: {
    permit:
      "visum, arbetstillstånd, uppehållstillstånd, tillstånd, sponsor, rätt att arbeta, rätt att jobba, behörig, lagligt",
    place:
      "arbeta i, arbeta från, arbeta på, arbeta hemifrån, jobba i, jobba från, jobba på, jobba hemifrån, distans, hemifrån, hybrid, på plats, =stad, =staden, =ort, =land, =landet, adress, bosatt, bostadsort, var bor, var i, postnummer, region, =kommun",
    letter:
      "=varför, motivation, motiver, =brev, lämplig, passar, lockar, intressera, hittade, hittat, fick reda, källa, ytterligare information, övrig information",
  },
  th: {
    permit: "วีซ่า, ใบอนุญาตทำงาน, ใบอนุญาตพำนัก, อนุญาตให้ทำงาน, สิทธิ, สปอนเซอร์, ถูกกฎหมาย",
    place:
      "ทำงานจาก, ทำงานได้, สามารถทำงาน, ระยะไกล, ไฮบริด, เมือง, จังหวัด, ประเทศ, ที่อยู่, ที่ไหน, สถานที่, รหัสไปรษณีย์, เขต, พื้นที่, พัก",
    letter: "ทำไม, เหตุผล, แรงจูงใจ, จดหมาย, เหมาะสม, สนใจ, ดึงดูด, พบ, แหล่ง, ข้อมูลเพิ่มเติม",
  },
  tr: {
    permit:
      "=vize, =vizesi, =vizeye, çalışma izni, çalışma izin, oturma izni, =izniniz, sponsor, çalışma hakkı, yasal, yetkili",
    place:
      "çalışabil, çalışmaya, çalışmak, çalışır, uzaktan, evden, hibrit, yerinde, sahada, şehir, şehri, ülke, adres, nerede, nereden, nereye, yaşamak, konum, ilçe, bölge, posta kodu",
    letter:
      "=neden, =niçin, =niye, motivasyon, mektup, mektub, ön yazı, uygun, çeken, cezbed, =ilginizi, =ilgini, buldunuz, öğrendiniz, nasıl ulaş, kaynak, ek bilgi, eklemek",
  },
  uk: {
    permit:
      "=віза, =візу, =візи, дозвіл, дозволу, спонсор, право на роботу, право працювати, посвідка на, посвідку на, легально, законно",
    place:
      "працювати, працюєте, віддален, дистанційн, гібридн, на місці, =місто, міста, місті, =країна, країни, країні, країну, адрес, живете, =де, =звідки, =куди, =жити, регіон, індекс",
    letter:
      "=чому, =навіщо, мотив, супровідн, =лист, =листа, підход, приваб, цікав, знайшли, джерело, додаткова інформац",
  },
  ur: {
    permit: "ویزا, پرمٹ, اجازت, اسپانسر, کفالت, حق حاصل, مجاز, قانونی, اقامہ",
    place:
      "کام کر, میں کام, سے کام, ریموٹ, گھر سے, ہائبرڈ, شہر میں, کس شہر, ملک, پتہ, کہاں, رہائش, رہتی, مقیم, مقام, صوبہ, ضلع, پوسٹل کوڈ, علاقہ",
    letter:
      "کیوں, کور لیٹر, خط, محرک, حوصلہ, موزوں, دلچسپی, کشش, ذریعہ, مزید معلومات, اضافی معلومات",
  },
  vi: {
    permit:
      "thị thực, =visa, giấy phép lao động, giấy phép làm việc, bảo lãnh, được phép làm, quyền làm việc, thẻ cư trú, hợp pháp, thường trú",
    place:
      "làm việc ở, làm việc tại, làm việc từ, làm việc trong, từ xa, tại nhà, trực tiếp, thành phố, quốc gia, =nước, địa chỉ, nơi ở, sinh sống, ở đâu, cư trú, địa điểm, tỉnh, quận, mã bưu",
    letter:
      "tại sao, vì sao, lý do, động lực, =thư, phù hợp, thu hút, quan tâm, hứng thú, tìm thấy, nguồn, thông tin bổ sung",
  },
};
