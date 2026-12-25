// The words of a name asked for as it is on an ID, as "Full name (as on ID card)" is
// (name-as-on.ts; ARCHITECTURE §4.4). A line for each language, "*" and the commas as in the
// language tables (languages/shape.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).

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

// The identity documents of each language besides those of its table, the short names a country has
// for its own card among them.
export const DOCUMENTS = [
  "id, id card, id document, identity card, identity document, identification, identification card, identification document, photo id, national id, national id card, national identity card, government id, government issued id, government issued photo id, passport, driving licence, driving license, driver's licence, driver's license, drivers license, drivers licence, residence permit, travel document, aadhaar, aadhaar card, aadhar, aadhar card, pan card, voter id, voter id card, nric, nric card, hkid, hkid card, emirates id, emirates id card, iqama, cnic, qid",
  "الهويه, هويه, هويتك, بطاقه الهويه, الهويه الوطنيه, بطاقه الهويه الوطنيه, البطاقه, بطاقه الرقم القومي, بطاقه الاحوال, بطاقه التعريف, بطاقه التعريف الوطنيه, البطاقه المدنيه, البطاقه الشخصيه, جواز السفر, جواز سفرك, الجواز, الاقامه, بطاقه الاقامه, رخصه القياده",
  "জাতীয় পরিচয়পত্র, জাতীয় পরিচয়পত্রের, এনআইডি, আধার কার্ড",
  "cccd, cmnd, căn cước, căn cước công dân, chứng minh nhân dân, chứng minh thư, thẻ căn cước, thẻ căn cước công dân",
  "आधार, आधार कार्ड, पैन कार्ड, मतदाता पहचान पत्र",
  "ktp, e ktp, kartu tanda penduduk, kartu keluarga",
  "kad pengenalan, mykad",
  "documento, documento de identidad, documento nacional de identidad, dni, nie, cédula, cédula de identidad, cédula de ciudadanía, carné de identidad, ine, credencial de elector",
  "documento de identidade, documento de identificação, identidade, cartão de cidadão, rg, cpf, cartão cpf",
  "شناسنامه, کارت ملی",
  "شناختی کارڈ, قومی شناختی کارڈ",
  "тазкира, личен документ, id карта, id картка, id kortelė, id karte",
];
export const RUN_DOCUMENTS = [
  "身份证, 身分證, 身份證, 身份证件, 证件, 證件, 有效证件, 台胞证",
  "身分証明書, 本人確認書類, 運転免許証, マイナンバーカード, 住民票",
  "주민등록증, 운전면허증, 외국인등록증",
  "บัตรประชาชน, บัตรประจำตัวประชาชน, บัตรประจำตัว, พาสปอร์ต",
];

// The words for "as" in the languages without spaces, where "和" and its like join two things too, so
// one of those counts only before a document and a word for "the same".
export const RUN_LIKE = ["如, 按, 按照, 根据, 根據, 依照", "ตาม, เหมือน, เหมือนกับ, ตรงกับ, ตรงตาม"];
export const RUN_WITH = ["与, 與, 和, 同, 跟"];
export const RUN_SAME = ["一致, 相同, 相符, 一样, 一樣"];

// What may stand between the word for "as" and the document, and says nothing more of either.
export const SHOWN = [
  "it, is, are, they, on, in, by, to, with, your, the, a, an, any, or, valid, official, shown, appears, appear, appearing, written, printed, stated, given, listed, mentioned, exactly, same",
  "هو, هي, في, على, من, او, ما, مكتوب, موضح, موضحه, مدون, مدونه, ورد, وارد, يظهر, تظهر, تماما, مع, ل",
  "yang, tertera, tertulis, tercantum, tercetak, pada, di, dalam, dengan, atau, anda, resmi",
  "như, trên, trong, ghi, in, đúng, với, của, hoặc, bạn",
  "के, में, पर, है, या, आपके, लिखा, दिया, गया, दिए, गए, मुद्रित",
  "এ, যেমন, আছে, আপনার, বা",
  "aparece, aparecen, figura, figuran, consta, está, en, el, la, su, tu, de, del, al, a, o, con, y, oficial, vigente, tal",
  "consta, constam, aparece, está, no, na, em, o, a, seu, sua, do, da, de, com, ao, ou, oficial",
  "کے, میں, پر, ہے, یا, آپ",
  "در, با, روی, که, آمده, است, یا, شما, درج, شده",
];
export const RUN_SHOWN = [
  "上, 的, 所示, 显示, 顯示, 您, 你, 或, 为准, 為準, 完全",
  "の, に, を, と, 記載, 表記, 通り, とおり, どおり, された, されている, 同じ",
  "의, 에, 과, 와, 동일, 동일하게, 기재된, 표기된, 상의, 같이",
  "ที่, ปรากฏ, ใน, บน, หรือ, กับ, ระบุ, ของ, คุณ",
];
