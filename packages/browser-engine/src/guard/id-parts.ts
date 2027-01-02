// The parts of an ID, as "Series" and "Issued by", which say what they are of only under a heading
// that names the ID (heads.ts; ARCHITECTURE §4.4). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { isPart } from "../answer-words.ts";
import { asksANumber, FILLING, foldAsked, MOST_WORDS, NUMBERS } from "./fill-words.ts";
import { fold } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { numbersOf } from "./number-forms.ts";
import { holdsOdd } from "./odd.ts";
import { finderOf, inTables, onlyOf } from "./phrases.ts";
import { isNumberName, isSensitive, namesADocument } from "./sensitive.ts";

// The series, the day of issue, who issued it, where, and how long it is good for, a line for each
// language. "*" and the commas are as in the language tables (languages/shape.ts).
const PARTS = [
  "series, serial, issue date, date of issue, date issued, issued, issued by, issued on, issued at, issued in, issuer, issuing authority, issuing office, issuing body, authority, place of issue, valid from, valid until, valid to, valid thru, valid through, expiry, expiry date, expiration date, date of expiry, expires, expires on, expires at, expiration, exp, exp date, validity, valid",
  "رقم, الرقم, سلسله, السلسله, تاريخ الاصدار, تاريخ اصدار, جهه الاصدار, جهه اصدار, مكان الاصدار, مكان اصدار, صادر عن, صادره عن, صادر من, صادره من, تاريخ الانتهاء, تاريخ انتهاء, تاريخ الصلاحيه, صالح حتى, صالحه حتى, انتهاء, الانتهاء, انتهاء الصلاحيه, صلاحيه, الصلاحيه",
  "seriya*, verilmə tarixi, verilmə tarixini, verildiyi tarix, kim tərəfindən verilib, verən orqan, verən orqanı, etibarlıdır, bitmə tarixi, etibarlılıq müddəti, etibarlılıq tarixi",
  "সিরিজ, ইস্যুর তারিখ, ইস্যু তারিখ, প্রদানের তারিখ, ইস্যুকারী কর্তৃপক্ষ, প্রদানকারী কর্তৃপক্ষ, মেয়াদ উত্তীর্ণের তারিখ, মেয়াদ, মেয়াদ শেষ, মেয়াদ শেষের তারিখ, মেয়াদোত্তীর্ণের তারিখ",
  "серия, дата на издаване, издаден от, издадена от, издаден на, издадена на, място на издаване, валиден до, валидна до, валидност, срок на валидност, дата на изтичане, дата на валидност, изтича на",
  "serija, datum izdavanja, izdao, izdala, izdano od, mjesto izdavanja, mesto izdavanja, tijelo izdavanja, vrijedi do, važi do, valjanost, rok valjanosti, važenje, rok važenja, datum isteka, istek, ističe",
  "série, datum vydání, vydal, vydáno, vydáno dne, místo vydání, orgán vydání, platnost do, platný do, platnost, datum platnosti, doba platnosti, konec platnosti, datum konce platnosti",
  "udstedelsesdato, udstedt, udstedt af, udstedt den, udstedelsessted, gyldig til, udløbsdato, udløb, udløber, gyldighed",
  "serie, afgiftedatum, datum van afgifte, datum afgifte, afgegeven door, afgegeven op, plaats van afgifte, geldig tot, geldig tot en met, vervaldatum, verloopdatum, verloopt op, geldigheid, geldigheidsdatum",
  "seeria, väljaandmise kuupäev, väljaandja, välja andnud, kehtiv kuni, kehtivus, kehtivusaeg, kehtivuse lõpp, aegumiskuupäev",
  "sarja, myöntämispäivä, myöntäjä, myöntäjän nimi, myöntänyt viranomainen, voimassa asti, viimeinen voimassaolopäivä, voimassaolo, voimassaoloaika, vanhenemispäivä, vanhenee, päättymispäivä",
  "date de délivrance, date d'émission, délivré, délivrée, délivré par, délivrée par, délivré le, délivrée le, délivré à, délivrée à, autorité de délivrance, autorité, lieu de délivrance, valable jusqu'au, valide jusqu'au, date d'expiration, expiration, expire le, validité, date de validité, date de fin de validité, date d'échéance",
  "ausstellungsdatum, ausgestellt, ausgestellt am, ausgestellt von, ausgestellt durch, ausstellende behörde, behörde, ausstellungsort, gültig bis, ablaufdatum, ablauf, läuft ab am, gültigkeit, gültigkeitsdatum, gültigkeitsdauer, gültig ab",
  "σειρά, ημερομηνία έκδοσης, εκδούσα αρχή, αρχή έκδοσης, τόπος έκδοσης, ισχύει έως, ημερομηνία λήξης, λήξη, ισχύς, διάρκεια ισχύος, ισχύει μέχρι",
  "סדרה, תאריך הנפקה, תאריך הוצאה, הונפק על ידי, הונפק ב, מקום הנפקה, רשות מנפיקה, בתוקף עד, תוקף, תפוגה, תאריך תפוגה, תאריך תוקף",
  "सीरीज, श्रृंखला, जारी करने की तारीख, जारी करने की तिथि, जारी तिथि, जारीकर्ता, जारी करने वाला प्राधिकारी, जारी करने का स्थान, समाप्ति तिथि, समाप्ति, समाप्ति की तारीख, समाप्ति तारीख, वैधता, वैधता तिथि, वैध तक",
  "sorozat, kiállítás dátuma, kiállítás dátumát, kiállítás kelte, kiállító hatóság, kiállító hatóságot, kiállította, kiállítás helye, érvényes, érvényesség, lejárat dátuma, lejárat, lejárati dátum, lejárati idő, érvényességi idő, érvényesség vége",
  "seri, tanggal terbit, tanggal penerbitan, tanggal dikeluarkan, dikeluarkan oleh, diterbitkan oleh, tempat dikeluarkan, tempat penerbitan, berlaku sampai, berlaku hingga, kedaluwarsa, kadaluarsa, tanggal kedaluwarsa, tanggal kadaluarsa, masa berlaku, tanggal berakhir",
  "data di rilascio, data rilascio, rilasciato, rilasciata, rilasciato da, rilasciata da, rilasciato il, rilasciata il, ente di rilascio, autorità, luogo di rilascio, valido fino al, valida fino al, scadenza, data di scadenza, validità, data di validità, scade il",
  "sērija, izdošanas datums, izdošanas datumu, izdevējs, izdevēju, izdevējiestāde, izdevējiestādi, izdota, izdošanas vieta, derīga līdz, derīgs līdz, derīguma termiņš, derīgums",
  "išdavimo data, išdavimo datą, išdavė, išduota, išdavusi įstaiga, išdavusią įstaigą, išdavimo vieta, išdavimo vietą, galioja iki, galiojimas, galiojimo data, galiojimo laikas, galiojimo pabaiga",
  "siri, tarikh dikeluarkan, tarikh keluaran, tempat dikeluarkan, sah sehingga, luput, tarikh luput, tarikh tamat, tarikh tamat tempoh, tempoh sah",
  "utstedelsesdato, utstedt, utstedt av, utstedt den, utstedelsessted, utløpsdato, utløp, utløper, gyldighet, gyldig til",
  "سری, تاریخ صدور, محل صدور, صادر شده توسط, صادرکننده, مرجع صدور, تاریخ انقضا, تاریخ اعتبار, انقضا, اعتبار, تاریخ پایان اعتبار, معتبر تا, مدت اعتبار",
  "serię, data wydania, datę wydania, wydany przez, wydana przez, wydane przez, wydany, organ wydający, miejsce wydania, ważny do, ważna do, data ważności, datę ważności, ważność, termin ważności, data wygaśnięcia, data upływu ważności, wygasa",
  "data de emissão, data de expedição, data da expedição, órgão emissor, órgão expedidor, emissor, emitido por, emitida por, expedido por, expedida por, entidade emissora, local de emissão, válido até, válida até, validade, data de validade, expiração, data de expiração, vencimento, data de vencimento, expira em",
  "data eliberării, data emiterii, eliberat, eliberată, eliberat de, eliberată de, emis de, emisă de, emitent, locul eliberării, valabil până la, valabilă până la, expirare, data expirării, data de expirare, expiră la, valabilitate, termen de valabilitate",
  "дата выдачи, дату выдачи, кем выдан, кем выдана, кем выдано, когда выдан, кем и когда выдан, выдан, выдана, орган выдавший документ, место выдачи, код подразделения, действителен до, срок действия, окончание срока действия, дата окончания срока действия, дату окончания срока действия, дата окончания, дату окончания, действует до, годен до, истекает",
  "серија, датум издавања, издао, издала, издато од, место издавања, важи до, важење, рок важења, датум истека, истек, истиче",
  "séria, dátum vydania, vydané, vydané dňa, miesto vydania, platnosť do, platnosť, dátum platnosti, doba platnosti, koniec platnosti, dátum skončenia platnosti",
  "fecha de expedición, fecha de emisión, expedido por, expedida por, emitido por, emitida por, expedido en, autoridad, autoridad emisora, autoridad expedidora, lugar de expedición, lugar de emisión, válido hasta, válida hasta, fecha de vencimiento, fecha de caducidad, vencimiento, expiración, fecha de expiración, caducidad, caduca, vence, vigencia, validez, fecha de validez",
  "utfärdandedatum, utfärdad, utfärdat, utfärdad av, utfärdat av, utfärdare, utfärdandeort, giltig till, giltigt till, giltig till och med, utgångsdatum, går ut, giltighet, giltighetstid, sista giltighetsdag",
  "veriliş tarihi, veren makam, veren kurum, düzenlenme tarihi, düzenleyen, verildiği yer, geçerlilik tarihi, son geçerlilik tarihi, geçerlilik, geçerlilik süresi, bitiş tarihi, son kullanma tarihi",
  "дата видачі, дату видачі, ким видано, ким виданий, ким видана, коли виданий, коли видано, виданий, видано, орган що видав, орган видачі, місце видачі, дійсний до, строк дії, термін дії, закінчення терміну дії, дата закінчення терміну дії, дату закінчення терміну дії, дата закінчення, дату закінчення, дійсна до, діє до",
  "سیریز, تاریخ اجراء, جاری کنندہ, جاری کرنے والا ادارہ, مقام اجراء, میعاد ختم ہونے کی تاریخ, میعاد, میعاد ختم, تاریخ تنسیخ, تاریخ میعاد",
  "ngày cấp, nơi cấp, cơ quan cấp, cấp bởi, có giá trị đến, ngày hết hạn, hết hạn, thời hạn, hạn sử dụng, có giá trị",
];
// The same in the languages that put no spaces between words, each with the particles it may put
// after one, as Korean does "을".
const RUN_PARTS = [
  "系列, 序列号, 序列號, 签发日期, 簽發日期, 发证日期, 發證日期, 签发机关, 簽發機關, 发证机关, 發證機關, 签发地, 簽發地, 有效期, 有效期至, 有效期限, 到期, 到期日, 到期日期, 有效日期, 失效日期",
  "記号, 発行日, 発行年月日, 交付日, 発行機関, 発行地, 発行国機関, 有効期限, 有効期間, 期限, 満了日, 有効期限日",
  "발급일, 발급일자, 발급기관, 발급처, 발급지, 만료일, 유효기간, 만료, 만료일자, 유효기한",
  "วันที่ออก, วันออกบัตร, ออกโดย, ออกให้โดย, หน่วยงานที่ออก, สถานที่ออก, วันหมดอายุ, หมดอายุ, วันที่หมดอายุ, วันสิ้นอายุ, ใช้ได้ถึง",
];
// A date and its parts, which any other thing has too, a line for each language.
const DATES = [
  "date, day, month, year, dd, mm, yy, yyyy, mm yy, mm yyyy, dd mm yyyy, mm dd yyyy, yyyy mm dd",
  "تاريخ, التاريخ, يوم, اليوم, شهر, الشهر, سنه, السنه, عام, العام",
  "tarix, tarixi, gün, ay, il",
  "তারিখ, দিন, মাস, বছর, সাল",
  "дата, ден, месец, година",
  "datum, dan, mjesec, mesec, godina",
  "datum, den, měsíc, rok",
  "dato, dag, måned, år",
  "datum, dag, maand, jaar",
  "kuupäev, päev, kuu, aasta",
  "päivämäärä, päivä, kuukausi, vuosi",
  "date, jour, mois, année, an",
  "datum, tag, monat, jahr",
  "ημερομηνία, ημέρα, μέρα, μήνας, μήνα, έτος",
  "תאריך, יום, חודש, שנה",
  "तारीख, तिथि, दिनांक, दिन, महीना, माह, वर्ष, साल",
  "dátum, dátumot, nap, hónap, év",
  "tanggal, hari, bulan, tahun",
  "data, giorno, mese, anno",
  "datums, datumu, diena, dienu, mēnesis, mēnesi, gads, gadu",
  "data, datą, diena, dieną, mėnuo, mėnesį, metai, metus",
  "tarikh, hari, bulan, tahun",
  "تاریخ, روز, ماه, سال",
  "data, datę, dzień, miesiąc, rok",
  "data, dia, mês, ano",
  "data, zi, ziua, lună, luna, an, anul",
  "дата, дату, день, месяц, год",
  "датум, дан, месец, година",
  "dátum, deň, mesiac, rok",
  "fecha, día, mes, año",
  "datum, dag, månad, år",
  "tarih, tarihi, gün, ay, yıl",
  "дата, дату, день, місяць, рік",
  "تاریخ, دن, مہینہ, ماہ, سال",
  "ngày, ngày tháng, tháng, năm",
];
const RUN_DATES = [
  "日期, 年月日, 年, 年份, 月, 月份, 日, 日付, 西暦",
  "날짜, 연월일, 년월일, 연도, 년도, 년, 월, 일",
  "วันที่, วัน, เดือน, ปี",
];
// What a form asks of besides an ID, a line for each language: trainings, schools, jobs, languages,
// skills, contacts and phones.
const TOPICS = [
  "training*, course*, education, school*, universit*, degree*, stud*, qualification*, certification*, job*, employer*, employment, experience*, career*, role*, internship*, language*, skill*, referee*, reference*, contact*, address*, project*, hobb*, availability, salary, phone*, telephone*, mobile, email*",
  "telefon*, telefoon*, téléphone*, teléfono*, puhelin*, telepon*, tālru*, điện thoại, τηλέφων*, телефон*",
  "هاتف, الهاتف, جوال, الجوال, تلفن, فون, טלפון, फ़ोन, फोन, ফোন*",
  "تدريب, التدريب, دوره, الدوره, دورات, الدورات, تعليم, التعليم, دراسه, الدراسه, مدرسه, المدرسه, جامعه, الجامعه, مؤهلات, المؤهلات, وظيفه, الوظيفه, وظائف, خبره, الخبره, خبرات, الخبرات, عمل, العمل, لغه, اللغه, لغات, اللغات, مهارات, المهارات, عنوان, العنوان, مراجع, المراجع",
  "təlim*, kurs*, təhsil*, məktəb*, universitet*, iş yer*, təcrübə*, dil*, bacarıq*, ünvan*",
  "প্রশিক্ষণ*, কোর্স*, শিক্ষা*, স্কুল*, বিশ্ববিদ্যালয়*, চাকরি*, অভিজ্ঞতা*, ভাষা*, দক্ষতা*, ঠিকানা*",
  "обучени*, курс*, образовани*, училищ*, университет*, работа, работодател*, опит, езици, умени*, адрес*, контакт*",
  "obuk*, tečaj*, kurs*, obrazovanj*, škol*, fakultet*, sveučilišt*, posao, poslodav*, iskustv*, jezi*, vještin*, veštin*, adres*, kontakt*",
  "školení, kurz*, vzdělání, škol*, univerzit*, zaměstnání, zaměstnavatel*, praxe, praxi, zkušenost*, jazyk*, dovednost*, adres*, kontakt*",
  "kursus, kurser, uddannelse*, skole*, universitet*, job, ansættelse*, arbejdsgiver*, erfaring*, sprog, kompetence*, adresse*, kontakt*",
  "training*, cursus*, opleiding*, school*, universiteit*, baan, werkgever*, werkervaring, ervaring*, talen, taal, vaardighed*, adres*, contact*",
  "koolitus*, kursus*, haridus*, kool*, ülikool*, töökoh*, töökogemus*, kogemus*, tööandja*, keeled, keel, oskus*, aadress*, kontakt*",
  "koulutu*, kurssi*, koulu*, yliopisto*, työpaik*, työkokemu*, työnantaja*, kokemu*, kiel*, taido*, osoit*, yhtey*",
  "formation*, cours, étud*, école*, universit*, diplôme*, emploi*, employeur*, expérience*, poste*, langue*, compétence*, adresse*, contact*",
  "weiterbildung*, fortbildung*, schulung*, kurs*, ausbildung*, schul*, studium, universität*, hochschul*, beruf*, arbeitgeber*, stelle, stellen, erfahrung*, sprach*, kenntnis*, adress*, kontakt*",
  "εκπαίδευση*, κατάρτιση*, σεμινάρι*, μαθήματα, σχολεί*, πανεπιστήμι*, σπουδ*, εργασία*, εργοδότ*, εμπειρί*, γλώσσ*, δεξιότητ*, διεύθυνση*, επικοινωνί*",
  "הכשרה, הכשרות, קורס, קורסים, השכלה, לימודים, אוניברסיטה, עבודה, מעסיק, ניסיון, שפות, שפה, כישורים, כתובת, קשר",
  "प्रशिक्षण, पाठ्यक्रम, कोर्स, शिक्षा, विद्यालय, स्कूल, विश्वविद्यालय, नौकरी, नियोक्ता, अनुभव, भाषा, भाषाएँ, कौशल, पता, संपर्क",
  "képzés*, tanfolyam*, tanulmány*, iskol*, egyetem*, végzettség*, munkahely*, munkáltató*, munkatapasztalat*, tapasztalat*, nyelv*, készség*, lakcím*, kapcsolat*",
  "pelatihan, kursus, pendidikan, sekolah, universitas, pekerjaan, pengalaman, bahasa, keahlian, keterampilan, alamat, kontak",
  "formazione, corso, corsi, istruzione, scuol*, universit*, studi, lavor*, datore di lavoro, esperienz*, lingu*, competenz*, indirizz*, contatt*",
  "apmācīb*, kurs*, izglītīb*, skol*, universitāt*, darbavie*, darba dev*, pieredz*, valod*, prasm*, adres*, kontakt*",
  "mokym*, kurs*, išsilavinim*, mokykl*, universitet*, darboviet*, darbdav*, patirt*, kalb*, įgūdž*, adres*, kontakt*",
  "latihan, kursus, pendidikan, sekolah, universiti, pekerjaan, majikan, pengalaman, bahasa, kemahiran, alamat",
  "kurs, kurser, opplæring*, utdanning*, skole*, universitet*, jobb*, arbeidsgiver*, arbeidserfaring*, erfaring*, språk*, ferdighet*, adresse*, kontakt*",
  "آموزش, دوره, دوره‌های, تحصیلات, مدرسه, دانشگاه, شغل, کارفرما, سابقه, سوابق, تجربه, زبان, مهارت, آدرس, نشانی, تماس",
  "szkoleni*, kurs*, wykształceni*, szkoł*, szkół*, uniwersytet*, studia, studiów, prac*, pracodawc*, doświadczeni*, język*, umiejętnoś*, adres*, kontakt*",
  "formação, formações, treinamento*, curso*, educação, escola*, universidade*, emprego*, empregador*, trabalho*, experiência*, idioma*, competência*, habilidade*, endereço*, morada, contato*, contacto*",
  "instruir*, curs*, educați*, studii*, școal*, universit*, angajator*, experienț*, loc de muncă, limb*, competenț*, adres*, contact*",
  "обучени*, курс*, образовани*, школ*, университет*, работ*, опыт*, должност*, язык*, навык*, адрес*, контакт*",
  "обук*, курс*, образовањ*, школ*, факултет*, универзитет*, посао, послодав*, искуств*, језик*, језиц*, вештин*, адрес*, контакт*",
  "školeni*, kurz*, vzdelan*, škol*, univerzit*, zamestnan*, zamestnávateľ*, prax*, skúsenost*, jazyk*, zručnost*, adres*, kontakt*",
  "formación, curso*, capacitación, estudio*, educación, escuela*, universidad*, empleo*, empleador*, trabajo*, experiencia*, idioma*, habilidad*, dirección, contacto*",
  "kurs*, utbildning*, skol*, universitet*, anställning*, arbetsgivar*, arbetslivserfarenhet*, erfarenhet*, jobb*, språk*, kompetens*, adress*, kontakt*",
  "eğitim*, kurs*, okul*, üniversite*, iş yer*, işveren*, deneyim*, tecrübe*, dil*, beceri*, adres*, iletişim*",
  "навчанн*, курс*, освіт*, школ*, університет*, робот*, роботодав*, досвід*, посад*, мов, мови, навич*, адрес*, контакт*",
  "تربیت, کورس, تعلیم, اسکول, یونیورسٹی, ملازمت, تجربہ, زبان, زبانیں, مہارت, پتہ, رابطہ",
  "đào tạo, khóa học, học vấn, trường học, đại học, công việc, việc làm, kinh nghiệm, ngôn ngữ, kỹ năng, địa chỉ, liên hệ",
];
// The same in the languages that put no spaces between words.
const RUN_TOPICS = [
  "教育, 学历, 學歷, 学校, 學校, 大学, 大學, 培训, 培訓, 课程, 課程, 工作, 职业, 職業, 经历, 經歷, 经验, 經驗, 语言, 語言, 技能, 联系, 聯繫, 聯絡, 地址, 电话, 電話, 手机, 手機",
  "学歴, 研修, 講座, 職歴, 職務, 勤務, 仕事, 経験, 言語, 語学, スキル, 連絡先, 住所",
  "학력, 교육, 학교, 대학, 연수, 과정, 경력, 직장, 직무, 경험, 언어, 외국어, 기술, 연락처, 주소, 전화",
  "การศึกษา, โรงเรียน, มหาวิทยาลัย, อบรม, หลักสูตร, ทำงาน, ประสบการณ์, ภาษา, ทักษะ, ติดต่อ, ที่อยู่, โทรศัพท์",
];
const phrases = (lists: readonly string[], unspaced: boolean) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));

// What the languages without spaces put around a name to ask for it, besides the words of their tables.
const RUN_ASKING = [
  "请选择, 請選擇, 输入, 輸入, 填写, 填寫, 选择, 選擇",
  "をご記入ください, を記入してください, を選択してください, をご選択ください, を選んでください, をお選びください",
  "을선택하세요, 를선택하세요, 을선택해주세요, 를선택해주세요, 을입력하십시오, 를입력하십시오, 하세요, 해주세요",
  "ใส่, ป้อน, เลือก",
];
/** Those, and Arabic's, whose words no table holds. */
const MORE_ASKING = [
  ...phrases(RUN_ASKING, true),
  ...phrases(
    ["يرجى, الرجاء, رجاء, من, فضلك, ادخل, ادخال, اكتب, كتابه, حدد, تحديد, اختر, اختيار"],
    false,
  ),
];
const ASKING = [
  ...phrases(["please, enter, type, provide, your, my, the, and, document, number", "و"], false),
  ...MORE_ASKING,
  ...inTables(LANGUAGES, ({ asking }) => asking),
  ...inTables(LANGUAGES, ({ and }) => and),
];
const PARTICLES = ["", ..."的はがをの은는이가을를의".split("")];
/** The phrases of the languages without spaces, each also with a particle after it. */
const withParticles = (lists: readonly string[]) =>
  phrases(lists, true).flatMap(({ text, unspaced }) =>
    PARTICLES.map((particle) => ({ text: `${text}${particle}`, unspaced })),
  );
/** Whether `text` holds no more than words of asking, as "your" and "please enter" are. */
export const isAsking = onlyOf(ASKING, []);
/** The phrases of the other languages, each also after Arabic's "and" and with no word `isSmall` knows. */
const inWords = (lists: readonly string[], isSmall = isAsking) =>
  phrases(lists, false).flatMap(({ text, unspaced }) => {
    const kept = text.split(" ").filter((word) => !isSmall(fold(word)));
    const forms = [text, ...(kept.length === 0 ? [] : [kept.join(" ")])];
    const joined = /\p{sc=Arabic}/u.test(text) ? forms.map((form) => `و${form}`) : [];
    return [...new Set([...forms, ...joined])].map((form) => ({ text: form, unspaced }));
  });
const isOnlyParts = onlyOf(
  [...inWords(PARTS), ...withParticles(RUN_PARTS), ...LANGUAGES.flatMap(numbersOf)],
  ASKING,
  MOST_WORDS,
);

const isOnlyDates = onlyOf([...inWords(DATES), ...withParticles(RUN_DATES)], ASKING, MOST_WORDS);
const holdsATopic = finderOf([...phrases(TOPICS, false), ...phrases(RUN_TOPICS, true)]);

/** Whether `words` name something a form asks of besides an ID, as a training or a job. */
export const namesATopic = (words: string): boolean => holdsATopic(fold(words));

// A longer name is a sentence.
const LONGEST = 80;
// What a page puts in brackets after a name says how to write it, as "(as printed)" does.
const IN_BRACKETS = /\([^()]*\)|\[[^[\]]*\]|（[^（）]*）|［[^［］]*］/g;

/** `name` without what a page puts in brackets after it, or nothing where it is no short name. */
function shortOf(name: string): string | undefined {
  const own = name.replaceAll(IN_BRACKETS, " ").trim();
  return /[\p{L}№#]/u.test(own) && own.length <= LONGEST ? own : undefined;
}

const wordsOf = (name: string): readonly string[] => name.match(/[\p{L}\p{M}]+/gu) ?? [];

/** Whether `name` names no more than a day, a month, a year or a date, in any of those languages. */
export function isBareDate(name: string): boolean {
  const own = shortOf(name);
  const words = own === undefined ? [] : wordsOf(own);
  if (own === undefined || words.length === 0) return false;
  if (isNumberName(own) || words.some(isNumberName)) return false;
  return isOnlyDates(fold(own)) || words.every(isPart);
}

/** Whether `name` names no more than a number, as "Number", "Nummer 1" and "#1" do. */
export function isBareNumber(name: string): boolean {
  const own = shortOf(name);
  return own !== undefined && (isNumberName(own) || wordsOf(own).every(isNumberName));
}

/**
 * Whether `name` names a part an ID has and not whose, as "Number", "Date" and "Issued by" do in
 * any language of the word lists.
 */
export function isPartOfId(name: string): boolean {
  const own = shortOf(name);
  if (own === undefined) return false;
  if (isBareDate(name) || isBareNumber(name) || isOnlyParts(fold(own))) return true;
  return wordsOf(own).every(isPart);
}

// The same three once more, without every word that only tells to fill a field in (fill-words.ts).
const ALL_ASKING = [...ASKING.filter(({ text }) => text !== "number"), ...FILLING];
const isFilling = onlyOf(ALL_ASKING, []);
const isAskedDate = onlyOf(
  [...inWords(DATES, isFilling), ...withParticles(RUN_DATES)],
  ALL_ASKING,
  MOST_WORDS,
);
const isAskedPart = onlyOf(
  [...inWords(PARTS, isFilling), ...withParticles(RUN_PARTS), ...NUMBERS],
  ALL_ASKING,
  MOST_WORDS,
);

/**
 * What `name` asks for of an ID in words that only tell to fill it in, as "Write the date here"
 * does, for the search for a heading alone: a word of them may be an answer on a list's button.
 */
export function askedOfId(name: string): "bare" | "number" | "part" | undefined {
  const own = shortOf(name);
  if (own === undefined) return undefined;
  const words = foldAsked(own);
  if (isAskedDate(words)) return "bare";
  if (asksANumber(own)) return "number";
  return isAskedPart(words) ? "part" : undefined;
}

// Over a group of fields this alone is the person's own, while a job, an employee and an
// application have an ID too, which more words tell.
const ID_ALONE = /^(?:your )?i\.?d\.?$/;

/** Whether `words` are "ID" and nothing else, as the title of a group of fields may be. */
export const isIdAlone = (words: string): boolean =>
  ID_ALONE.test(
    words
      .replaceAll(/[^\p{L}\p{N}.]+/gu, " ")
      .trim()
      .toLowerCase(),
  );

// The mark that draws the sign before it as a picture, which a title may start with.
const AS_PICTURE = /(?<=\p{Extended_Pictographic})\uFE0F/gu;

/**
 * Whether `words` over some fields name an ID, ask for what only the person gives, or hold an odd
 * character, which may make them read as something else, as a field's words may (odd.ts).
 */
export const headsPrivate = (words: string): boolean =>
  namesADocument(words) ||
  isSensitive({ name: words }) ||
  holdsOdd(words.replaceAll(AS_PICTURE, ""));

// The longest word a language may write a document and its number in.
const LONGEST_WORD = 40;

/** Whether `word` is a document and its number written as one, as "Reisepassnummer" and "护照号码". */
function numbersOne(word: string): boolean {
  const letters = Array.from(word);
  if (letters.length > LONGEST_WORD) return false;
  return letters.some((_, at) => {
    const [first, last] = [letters.slice(0, at).join(""), letters.slice(at).join("")];
    if (first === "") return isNumberName(word);
    return (
      (isNumberName(last) && namesADocument(first)) || (isNumberName(first) && namesADocument(last))
    );
  });
}

/**
 * Whether `words` ask for one answer about an ID or another thing only the person gives, as
 * "Passport number" does and "Passport details" does not. "ID" alone may be an answer, as a state's
 * short name is, so only the search for a heading takes it for a question (heads.ts).
 */
export const asksForOne = (words: string): boolean =>
  isSensitive({ name: words }) && (!namesADocument(words) || words.split(/\s+/).some(numbersOne));
