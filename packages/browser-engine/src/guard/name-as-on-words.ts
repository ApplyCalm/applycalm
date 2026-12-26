// The words of a name asked for as it is on an ID, as "Full name (as on ID card)" is
// (name-as-on.ts; ARCHITECTURE §4.4). A line for each language, with commas between
// its phrases. Each phrase is whole: none has a "*", since a word with any ending may be a document's
// number, as "Reisepassnummer" is. A change here is the owner's to read line by line (AGENTS.md,
// rule 28).

// A name, a full, a first and a last one, and no other: no birth name, no account's, no address.
export const NAMES = [
  "name, names, full name, first name, last name, given name, given names, family name, surname, name and surname, name surname, first and last name, first name and last name, first name last name",
  "الاسم, اسم, الاسم الكامل, الاسم بالكامل, الاسم كاملا, الاسم الثلاثي, الاسم الرباعي, الاسم الاول, الاسم الاخير, اسم العائله, اللقب, الاسم واللقب",
  "ad, adı, adınız, soyad, soyadı, soyadınız, ad soyad, ad və soyad, tam ad, adı soyadı, adı və soyadı",
  "নাম, পুরো নাম, পূর্ণ নাম, সম্পূর্ণ নাম, প্রথম নাম, শেষ নাম, পদবি",
  "име, имена, пълно име, собствено име, фамилия, име и фамилия, трите имена, три имена",
  "ime, prezime, ime i prezime, puno ime, puno ime i prezime",
  "jméno, příjmení, jméno a příjmení, celé jméno, křestní jméno",
  "navn, fulde navn, fornavn, efternavn, for og efternavn, fornavn og efternavn",
  "naam, volledige naam, voornaam, voornamen, achternaam, familienaam, voor en achternaam, voornaam en achternaam",
  "nimi, täisnimi, eesnimi, perekonnanimi, perenimi, ees ja perekonnanimi, ees ja perenimi",
  "nimi, koko nimi, etunimi, etunimet, sukunimi, etu ja sukunimi, etunimi ja sukunimi",
  "nom, noms, prénom, prénoms, nom complet, nom de famille, nom et prénom, nom et prénoms, prénom et nom, nom prénom",
  "name, vollständiger name, voller name, vorname, vornamen, nachname, familienname, zuname, vor und nachname, vorname und nachname, name und vorname",
  "όνομα, ονοματεπώνυμο, επώνυμο, επίθετο, πλήρες όνομα, όνομα και επώνυμο, όνομα επώνυμο",
  "שם, שם מלא, שם פרטי, שם משפחה, שם פרטי ושם משפחה, שם ושם משפחה",
  "नाम, पूरा नाम, पहला नाम, अंतिम नाम, उपनाम, कुलनाम",
  "név, teljes név, neve, teljes neve, keresztnév, utónév, vezetéknév, családnév, vezetéknév és keresztnév, családi és utónév",
  "nama, nama lengkap, nama depan, nama belakang, nama keluarga",
  "nome, cognome, nome e cognome, cognome e nome, nome completo, nome cognome, cognome nome",
  "vārds, uzvārds, vārds un uzvārds, vārds uzvārds, pilns vārds, pilns vārds un uzvārds",
  "vardas, pavardė, vardas ir pavardė, vardas pavardė, pilnas vardas",
  "nama, nama penuh, nama pertama, nama akhir, nama keluarga",
  "navn, fullt navn, fornavn, etternavn, for og etternavn, fornavn og etternavn",
  "نام, نام کامل, نام خانوادگی, نام و نام خانوادگی",
  "imię, imiona, nazwisko, imię i nazwisko, imię nazwisko, pełne imię i nazwisko",
  "nome, nome completo, primeiro nome, último nome, sobrenome, apelido, nome e sobrenome, nome e apelido",
  "nume, prenume, nume complet, numele complet, nume și prenume, numele și prenumele, nume prenume, nume de familie",
  "имя, фамилия, полное имя, фио, ф и о, имя и фамилия, фамилия и имя, имя фамилия, фамилия имя, фамилия имя отчество, фамилия имя и отчество",
  "име, презиме, име и презиме, пуно име, пуно име и презиме",
  "meno, priezvisko, meno a priezvisko, celé meno, krstné meno",
  "nombre, nombres, apellido, apellidos, nombre completo, nombre y apellido, nombre y apellidos, nombres y apellidos, primer nombre",
  "namn, fullständigt namn, hela namnet, förnamn, efternamn, för och efternamn, förnamn och efternamn",
  "ad, soyad, adı, soyadı, ad soyad, adı soyadı, ad ve soyad, adınız, soyadınız, adınız soyadınız, tam ad, isim, soyisim, isim soyisim",
  "ім'я, прізвище, повне ім'я, піб, п і б, ім'я та прізвище, прізвище та ім'я, ім'я прізвище, прізвище ім'я, прізвище ім'я по батькові, прізвище ім'я та по батькові",
  "نام, پورا نام, مکمل نام, پہلا نام, آخری نام, خاندانی نام",
  "họ tên, họ và tên, tên, tên đầy đủ, họ, họ và tên đầy đủ, họ tên đầy đủ",
];
export const RUN_NAMES = [
  "姓名, 名字, 全名, 姓, 名, 姓氏, 中文姓名, 英文姓名",
  "氏名, お名前, 名前, 姓, 名, 姓名, フルネーム",
  "성명, 이름, 성, 성함, 전체이름",
  "ชื่อ, ชื่อเต็ม, นามสกุล, ชื่อนามสกุล, ชื่อและนามสกุล, ชื่อสกุล",
];

// The identity documents, in each form that stands after a language's word for "as". A card or a
// certificate of no kind may be a payment card or a school's, so none is here.
export const DOCUMENTS = [
  "id, id card, id document, id proof, identity card, identity document, identity proof, identification, identification card, identification document, photo id, national id, national id card, national identity card, government id, government issued id, government issued photo id, passport, driving licence, driving license, driver's licence, driver's license, drivers license, drivers licence, residence permit, travel document, aadhaar, aadhaar card, aadhar, aadhar card, pan card, voter id, voter id card, nric, nric card, hkid, hkid card, emirates id, emirates id card, iqama, cnic, qid",
  "الهويه, هويه, هويتك, بطاقه الهويه, الهويه الوطنيه, بطاقه الهويه الوطنيه, بطاقه الرقم القومي, بطاقه الاحوال, بطاقه التعريف, بطاقه التعريف الوطنيه, البطاقه المدنيه, البطاقه الشخصيه, جواز السفر, جواز سفرك, الاقامه, بطاقه الاقامه, رخصه القياده",
  "pasport, pasportda, pasportdakı, şəxsiyyət vəsiqəsi, şəxsiyyət vəsiqəsində, şəxsiyyət vəsiqəsinə, şəxsiyyət vəsiqəsindəki, sürücülük vəsiqəsi, sürücülük vəsiqəsində",
  "পাসপোর্ট, পাসপোর্টের, ড্রাইভিং লাইসেন্স, ড্রাইভিং লাইসেন্সের, পরিচয়পত্র, পরিচয়পত্রের, জাতীয় পরিচয়পত্র, জাতীয় পরিচয়পত্রের, এনআইডি, আধার কার্ড",
  "паспорт, паспорта, паспортът, лична карта, личната карта, шофьорска книжка, шофьорската книжка, документ за самоличност, личен документ, личния документ, id карта",
  "putovnica, putovnici, putovnice, osobna iskaznica, osobne iskaznice, osobnoj iskaznici, vozačka dozvola, vozačke dozvole, vozačkoj dozvoli, pasoš, pasošu, pasoša, lična karta, lične karte, ličnoj karti",
  "cestovní pas, cestovního pasu, občanský průkaz, občanského průkazu, řidičský průkaz, řidičského průkazu, průkaz totožnosti, průkazu totožnosti, doklad totožnosti, dokladu totožnosti, pasu",
  "pas, passet, id kort, id kortet, identitetskort, identitetskortet, legitimation, legitimationen, kørekort, kørekortet, opholdskort, opholdskortet",
  "paspoort, identiteitskaart, identiteitsbewijs, id kaart, id bewijs, rijbewijs, verblijfsvergunning, verblijfsdocument, reisdocument, legitimatie, legitimatiebewijs",
  "pass, passi, passis, id kaart, id kaardi, id kaardil, isikutunnistus, isikutunnistuse, isikutunnistusel, juhiluba, juhiloa, juhiloal",
  "passin, passissa, henkilökortti, henkilökortin, henkilökortissa, henkilöllisyystodistus, henkilöllisyystodistuksen, henkilöllisyystodistuksessa, ajokortti, ajokortin, ajokortissa",
  "passeport, carte d'identité, carte nationale d'identité, pièce d'identité, document d'identité, permis de conduire, titre de séjour, carte de séjour",
  "reisepass, personalausweis, ausweis, führerschein, aufenthaltstitel, aufenthaltserlaubnis, reisedokument, identitätsnachweis, identitätsdokument",
  "διαβατήριο, διαβατηρίου, ταυτότητα, ταυτότητας, άδεια οδήγησης, άδειας οδήγησης, δίπλωμα οδήγησης, διπλώματος οδήγησης, άδεια διαμονής, άδειας διαμονής",
  "דרכון, הדרכון, בדרכון, תעודת זהות, תעודת הזהות, בתעודת זהות, בתעודת הזהות, תעודה מזהה, בתעודה מזהה, תעודת זיהוי, רישיון נהיגה, רישיון הנהיגה, ברישיון הנהיגה",
  "आधार, आधार कार्ड, पैन कार्ड, मतदाता पहचान पत्र, पासपोर्ट, ड्राइविंग लाइसेंस, पहचान पत्र, पहचानपत्र, निवास परमिट, पहचान दस्तावेज",
  "útlevél, útlevélben, személyi igazolvány, személyi igazolványban, személyazonosító igazolvány, személyazonosító igazolványban, jogosítvány, jogosítványban, vezetői engedély, vezetői engedélyben",
  "ktp, e ktp, kartu tanda penduduk, kartu keluarga, kartu identitas, paspor, surat izin mengemudi, izin tinggal, kitas, bukti identitas, dokumen identitas, tanda pengenal",
  "passaporto, carta d'identità, carta di identità, documento d'identità, documento di identità, documento di riconoscimento, patente, patente di guida, permesso di soggiorno, carta di soggiorno, documento di viaggio",
  "pase, pasē, pases, pasei, personas apliecība, personas apliecībā, personas apliecības, personas apliecībai, id karte, id kartē, vadītāja apliecība, vadītāja apliecībā",
  "pasas, pasą, asmens tapatybės kortelė, asmens tapatybės kortelėje, asmens tapatybės kortelę, tapatybės kortelė, tapatybės kortelėje, tapatybės kortelę, id kortelė, id kortelėje, id kortelę, vairuotojo pažymėjimas, vairuotojo pažymėjime, vairuotojo pažymėjimą",
  "kad pengenalan, mykad, pasport, lesen memandu, dokumen pengenalan, dokumen pengenalan diri, bukti pengenalan",
  "pass, passet, id kort, id kortet, identitetskort, identitetskortet, legitimasjon, legitimasjonen, førerkort, førerkortet, oppholdskort, oppholdskortet",
  "گذرنامه, پاسپورت, گواهینامه رانندگی, گواهی نامه رانندگی, کارت ملی, شناسنامه, کارت شناسایی, مدرک شناسایی",
  "paszport, paszportu, paszportem, dowód osobisty, dowodu osobistego, dowodem osobistym, prawo jazdy, prawa jazdy, prawem jazdy, karta pobytu, karty pobytu, dokument tożsamości, dokumentu tożsamości, dokumentem tożsamości",
  "passaporte, carteira de motorista, carteira de habilitação, cnh, carteira de trabalho, carteira de identidade, carta de condução, autorização de residência, título de residência, documento de viagem, documento de identidade, documento de identificação, documento, identidade, cartão de cidadão, rg, cpf, cartão cpf",
  "pașaport, pașaportul, pașaportului, buletin, buletinul, buletinului, carte de identitate, cartea de identitate, cărții de identitate, act de identitate, actul de identitate, actului de identitate, permis de conducere, permisul de conducere, permisului de conducere",
  "паспорт, паспорта, паспорту, паспорте, загранпаспорт, загранпаспорта, загранпаспорту, загранпаспорте, удостоверение личности, удостоверения личности, удостоверению личности, удостоверении личности, водительское удостоверение, водительского удостоверения, вид на жительство, вида на жительство, тазкира",
  "пасош, пасоша, пасошу, лична карта, личне карте, личној карти, возачка дозвола, возачке дозволе, возачкој дозволи",
  "cestovný pas, cestovného pasu, občiansky preukaz, občianskeho preukazu, vodičský preukaz, vodičského preukazu, preukaz totožnosti, preukazu totožnosti, doklad totožnosti",
  "pasaporte, documento, documento de identidad, documento nacional de identidad, documento de identificación, dni, cédula, cédula de identidad, cédula de ciudadanía, carné de identidad, carnet de identidad, ine, credencial de elector, carnet de conducir, carné de conducir, permiso de conducir, licencia de conducir, permiso de residencia, tarjeta de residencia, documento de viaje",
  "pass, passet, id kort, id kortet, identitetskort, identitetskortet, legitimation, legitimationen, id handling, id handlingen, identitetshandling, körkort, körkortet, uppehållskort",
  "pasaport, pasaportta, pasaporttaki, pasaporta, nüfus cüzdanı, nüfus cüzdanında, nüfus cüzdanındaki, nüfus cüzdanına, kimlik kartı, kimlik kartında, kimlik kartındaki, kimlik kartına, kimlik belgesi, kimlik belgesinde, kimlik belgesindeki, kimlik belgesine, sürücü belgesi, sürücü belgesindeki, ehliyet, ehliyetteki",
  "паспорт, паспорта, паспорту, паспорті, паспортом, посвідчення особи, посвідчення водія, водійське посвідчення, посвідка на проживання, посвідки на проживання, id картка, id картки, id карта",
  "پاسپورٹ, ڈرائیونگ لائسنس, شناختی کارڈ, قومی شناختی کارڈ, شناختی دستاویز",
  "cccd, cmnd, căn cước, căn cước công dân, chứng minh nhân dân, chứng minh thư, thẻ căn cước, thẻ căn cước công dân, hộ chiếu, giấy phép lái xe, bằng lái xe, thẻ tạm trú, giấy tờ tùy thân",
];
export const RUN_DOCUMENTS = [
  "身份证, 身分證, 身份證, 身份证件, 身份证明, 身份證明, 证件, 證件, 有效证件, 有效證件, 台胞证, 护照, 護照, 驾驶证, 驾照, 駕照, 駕駛執照, 居留证, 居留證, 户口簿, 通行证, 通行證",
  "パスポート, 旅券, 身分証, 身分証明書, 本人確認書類, 運転免許証, 在留カード, マイナンバーカード, 住民票",
  "여권, 신분증, 주민등록증, 운전면허증, 외국인등록증, 영주증",
  "บัตรประชาชน, บัตรประจำตัวประชาชน, บัตรประจำตัว, พาสปอร์ต, หนังสือเดินทาง, ใบขับขี่",
];

/**
 * How a language says that a name is as on a document: `as`, some of `shown`, the document, some of
 * `last` and `after`, in this order and with nothing else, where each list the language has none of
 * is left out. `as` and `after` each stand there where the language has one.
 */
export interface SaysAsOn {
  readonly as?: string;
  /** What may stand before the document, and says nothing more of either. */
  readonly shown?: string;
  /** What joins two documents of which either will do. */
  readonly or?: string;
  /** What may stand after the document, and says nothing more of it. */
  readonly last?: string;
  readonly after?: string;
  /** Whether the language puts no spaces between its words. */
  readonly unspaced?: boolean;
}

export const SAYS_AS_ON: readonly SaysAsOn[] = [
  {
    as: "as, same as, the same as, like, per, as per, exactly as, exactly like, according to, must match, should match, matches, matching, identical to, in line with",
    shown:
      "it, is, are, they, on, in, by, to, with, your, the, a, an, any, valid, official, shown, appears, appear, appearing, written, printed, stated, given, listed, mentioned, exactly",
    or: "or",
  },
  {
    as: "كما, حسب, وفق, وفقا, طبق, طبقا, مطابق, مطابقه, مثل, تماما كما",
    shown: "هو, هي, في, على, مكتوب, موضح, موضحه, مدون, مدونه, ورد, وارد, يظهر, تظهر, تماما, مع, ل",
    or: "او",
  },
  { after: "olduğu kimi, kimi, uyğun olaraq" },
  { shown: "আপনার", or: "বা", after: "অনুযায়ী, অনুসারে, মতো, মত" },
  { as: "както, така както, точно както, според, съгласно" },
  {
    as: "kao, isto kao, kako, prema, sukladno, u skladu s, у складу са, као, исто као, како, према",
  },
  { as: "jak, jako, stejně jako, podle, dle, přesně jak, tak jak, rovnako ako, ako, podľa" },
  {
    as: "som, ligesom, samme som, ifølge, i henhold til, præcis som, slik, akkurat som, likt, enligt, precis som, samma som",
  },
  { as: "zoals, volgens, conform, hetzelfde als, precies zoals, net als" },
  { as: "nagu, vastavalt, täpselt nagu, kuten, täsmälleen kuten, samoin kuin" },
  { after: "mukaan, mukaisesti, mukainen, järgi, kohaselt" },
  {
    as: "comme, tel que, telle que, tels que, selon, conformément, conforme, identique, exactement comme, d'après",
  },
  { as: "wie, laut, gemäß, gemäss, entsprechend, genau wie, so wie, lt, identisch" },
  { as: "όπως, σύμφωνα, ακριβώς όπως, κατά" },
  { as: "כמו, כפי, בדיוק כפי, לפי, בהתאם, כמופיע, כרשום" },
  {
    shown: "आपके",
    or: "या",
    last: "के, में, पर, दिए, गए, लिखे, मुद्रित",
    after: "के अनुसार, अनुसार, जैसा, जैसे",
  },
  { as: "ahogy, ahogyan, úgy ahogy, pontosan ahogy" },
  { after: "szerint, szerinti" },
  {
    as: "sesuai, sesuai dengan, seperti, sama dengan, sama seperti, menurut, mengikut, persis seperti, berdasarkan",
    shown: "yang, tertera, tertulis, tercantum, tercetak, pada, di, dalam, dengan",
    or: "atau",
    last: "anda",
  },
  { as: "come, così come, secondo, conforme, esattamente come, uguale" },
  { as: "kā, tāpat kā, saskaņā, atbilstoši, precīzi kā, kaip, taip kaip, pagal, tiksliai kaip" },
  { as: "طبق, مطابق, مانند, همانند, بر اساس", shown: "در, با, روی", or: "یا", last: "شما" },
  { as: "tak jak, tak samo jak, jak, zgodnie z, zgodne z, według, wg, dokładnie jak" },
  {
    as: "como, tal como, conforme, segundo, de acordo com, igual, exatamente como",
    shown: "consta, constam, aparece, está, no, na, em, o, a, seu, sua, do, da",
    or: "ou",
  },
  { as: "ca, ca în, așa cum, conform, la fel ca, exact ca, potrivit" },
  { as: "как, так как, точно как, согласно, как в" },
  {
    as: "como, tal como, tal y como, conforme, según, de acuerdo con, igual, exactamente como",
    shown: "aparece, aparecen, figura, figuran, consta, está, en, el, la, su, tu, del, al",
    or: "o",
  },
  { after: "olduğu gibi, gibi, göre, ile aynı" },
  { as: "як, так як, точно як, згідно, згідно з, відповідно до" },
  { shown: "آپ کے", or: "یا", last: "کے, میں, پر", after: "کے مطابق, جیسا, جیسے" },
  {
    as: "giống, như, đúng như, theo",
    shown: "trên, trong, ghi, in, đúng, với",
    or: "hoặc",
    last: "của bạn",
  },
  {
    unspaced: true,
    as: "如, 按, 按照, 根据, 根據, 依照",
    shown: "您的, 您, 你的, 你",
    or: "或",
    last: "上, 的, 所示, 显示, 顯示",
  },
  {
    unspaced: true,
    as: "与, 與, 和, 同, 跟",
    shown: "您的, 您, 你的, 你",
    or: "或",
    last: "上, 的, 所示, 显示, 顯示, 完全",
    after: "一致, 相同, 相符, 一样, 一樣",
  },
  {
    unspaced: true,
    or: "または, もしくは",
    after:
      "と同じ, と一致, のとおり, の通り, どおり, 通り, に記載, に記載の, に記載の通り, に記載のとおり, 記載の通り, 記載のとおり, 記載どおり, の記載どおり, に記載されている通り, に記載されているとおり",
  },
  {
    unspaced: true,
    or: "또는",
    after:
      "과동일, 와동일, 과동일하게, 와동일하게, 과같은, 와같은, 과같이, 와같이, 에기재된, 에적힌, 에기재된대로, 에표기된대로, 대로",
  },
  {
    unspaced: true,
    as: "ตาม, เหมือน, เหมือนกับ, ตรงกับ, ตรงตาม",
    shown: "ที่, ปรากฏ, ใน, บน, ระบุ",
    or: "หรือ",
    last: "ของคุณ",
  },
];
