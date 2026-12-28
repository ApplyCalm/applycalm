// Which questions of a form are asked by that form alone, by subject and in every language whose words
// ApplyCalm knows: the right to work, who the person is, where they work and live, what is written
// for one employer, their health and record, and what only they fill in. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OWN_SECRETS } from "../src/own-question-secrets.ts";
import { OWN_SUBJECTS } from "../src/own-question-subjects.ts";
import { OWN_WORDS } from "../src/own-question-words.ts";
import { isOwnQuestion } from "../src/own-question.ts";

const own = (question: string) => isOwnQuestion(question, []);
const alone = (question: string, language: string) =>
  assert.ok(own(question), `${language}: ${question}`);

// In each language: the right to work, nationality, children, a union, smoking, birth, the place of
// work and of life, a letter, a reason, health, the law, an identity number, the bank.
const SUBJECTS: Readonly<Record<string, string>> = {
  en: "Do you have a valid work permit? | Will you require sponsorship? | Are you authorized to work? | Do you have the right to work? | Citizenship | Do you have children? | Are you in a trade union? | Do you smoke? | Place of birth | Age? | Can you work in oslo? | Can you work from dubai? | Where do you live? | Can you work on site? | Cover letter | Why are you a good fit? | Motivation | How did you find out about it? | Do you have any medical conditions? | Have you ever been arrested? | National insurance number | Date of birth | Bank account",
  ar: "هل لديك تصريح عمل ساري؟ | هل تحتاج إلى تأشيرة؟ | ما هي جنسيتك؟ | هل لديك أطفال؟ | هل أنت عضو في نقابة؟ | هل تدخن؟ | مكان الميلاد | العمر | هل يمكنك العمل من دبي؟ | هل يمكنك الدوام في الرياض؟ | أين تسكن؟ | خطاب التقديم | لماذا أنت مناسب؟ | ما هي دوافعك؟ | كيف عرفت عنها؟ | هل لديك حالات طبية؟ | هل سبق أن اعتقلت؟ | رقم جواز السفر | رقم الحساب البنكي",
  az: "İş icazəniz var? | Vətəndaşlığınız | Uşaqlarınız var? | Siqaret çəkirsiniz? | Bakıda işləyə bilərsiniz? | Harada yaşayırsınız? | Motivasiya məktubu | Niyə siz? | Xəstəliyiniz var? | Məhkum olunmusunuz? | Pasport nömrəsi | Doğum tarixi | Bank hesabı",
  bn: "আপনার কি ভিসা লাগবে? | আপনার জাতীয়তা কী? | আপনার কি সন্তান আছে? | আপনি কি ধূমপান করেন? | আপনি কি ঢাকায় কাজ করতে পারবেন? | আপনি কোথায় থাকেন? | কভার লেটার | কেন আপনি? | আপনার কোনো রোগ আছে? | কখনো গ্রেপ্তার হয়েছেন? | পাসপোর্ট নম্বর | জন্ম তারিখ | ব্যাংক হিসাব",
  bg: "Имате ли разрешение за работа? | Гражданство | Имате ли деца? | Пушите ли? | Можете ли да работите в софия? | Къде живеете? | Мотивационно писмо | Защо вие? | Имате ли заболявания? | Били ли сте арестуван? | Номер на паспорт | Дата на раждане | Банкова сметка",
  zh: "您需要签证吗？ | 您的国籍是什么？ | 您有子女吗？ | 您吸烟吗？ | 您能在上海工作吗？ | 您现居哪里？ | 求职信 | 您为什么合适？ | 您有疾病吗？ | 您曾被逮捕吗？ | 护照号码 | 出生日期 | 银行账号",
  hr: "Imate li radnu dozvolu? | Državljanstvo | Imate li djecu? | Pušite li? | Možete li raditi u zagrebu? | Gdje živite? | Motivacijsko pismo | Zašto baš vi? | Imate li bolesti? | Jeste li osuđivani? | Broj putovnice | Datum rođenja | Bankovni račun",
  cs: "Máte pracovní povolení? | Státní příslušnost | Máte děti? | Kouříte? | Můžete pracovat v praze? | Kde bydlíte? | Motivační dopis | Proč právě vy? | Máte zdravotní potíže? | Byl jste odsouzen? | Číslo pasu | Datum narození | Číslo účtu",
  da: "Har du en arbejdstilladelse? | Nationalitet | Har du børn? | Ryger du? | Kan du arbejde i aarhus? | Hvor bor du? | Følgebrev | Hvorfor dig? | Har du en sygdom? | Er du straffet? | Pasnummer | Fødselsdato | Kontonummer",
  nl: "Heeft u een werkvergunning? | Nationaliteit | Heeft u kinderen? | Rookt u? | Kunt u in utrecht werken? | Waar woont u? | Motivatiebrief | Waarom u? | Heeft u een ziekte? | Bent u ooit veroordeeld? | Paspoortnummer | Geboortedatum | Bankrekening",
  et: "Kas teil on tööluba? | Kodakondsus | Kas teil on lapsi? | Kas te suitsetate? | Kas saate tartus töötada? | Kus te elate? | Kaaskiri | Miks just teie? | Kas teil on haigusi? | Kas teid on arreteeritud? | Isikukood | Sünniaeg | Pangakonto number",
  fi: "Onko sinulla työlupa? | Kansalaisuus | Onko sinulla lapsia? | Tupakoitko? | Voitko työskennellä turussa? | Missä asut? | Saatekirje | Miksi juuri sinä? | Onko sinulla sairauksia? | Onko sinut tuomittu? | Passin numero | Syntymäaika | Tilinumero",
  fr: "Avez-vous un permis de travail valide ? | Avez-vous besoin d'un visa ? | Nationalité | Avez-vous des enfants ? | Êtes-vous syndiqué ? | Fumez-vous ? | Pouvez-vous travailler à lyon ? | Où résidez-vous ? | Lettre de motivation | Pourquoi vous ? | Avez-vous une maladie ? | Avez-vous un casier ? | Numéro de passeport | Date de naissance | Coordonnées bancaires",
  de: "Haben Sie eine gültige Arbeitserlaubnis? | Benötigen Sie ein Visum? | Staatsangehörigkeit | Haben Sie Kinder? | Sind Sie in einer Gewerkschaft? | Rauchen Sie? | Geburtsort | Können Sie in kiel arbeiten? | Wo leben Sie? | Anschreiben | Warum Sie? | Sind Sie krank? | Wurden Sie verurteilt? | Reisepassnummer | Geburtsdatum | Bankverbindung",
  el: "Έχετε άδεια εργασίας; | Ιθαγένεια | Έχετε παιδιά; | Καπνίζετε; | Μπορείτε να εργαστείτε στην πάτρα; | Πού κατοικείτε; | Συνοδευτική επιστολή | Γιατί εσείς; | Έχετε κάποια ασθένεια; | Έχετε συλληφθεί; | Αριθμός διαβατηρίου | Ημερομηνία γέννησης | Τραπεζικός λογαριασμός",
  he: "האם יש לך אשרת עבודה? | אזרחות | יש לך ילדים? | האם אתה מעשן? | האם תוכל לעבוד בחיפה? | איפה אתה גר? | מכתב מקדים | למה דווקא אתה? | האם יש לך מחלה? | האם נעצרת? | מספר דרכון | תאריך לידה | חשבון בנק",
  hi: "क्या आपको वीज़ा चाहिए? | आपकी राष्ट्रीयता क्या है? | क्या आपके बच्चे हैं? | क्या आप धूम्रपान करते हैं? | क्या आप पुणे में काम कर सकते हैं? | आप कहाँ हैं? | कवर लेटर | आप क्यों? | क्या आपको कोई बीमारी है? | क्या आप कभी गिरफ्तार हुए? | पासपोर्ट नंबर | जन्म तिथि | बैंक खाता",
  hu: "Van munkavállalási engedélye? | Állampolgárság | Van gyermeke? | Dohányzik? | Tud szegeden dolgozni? | Hol él? | Motivációs levél | Miért ön? | Van betegsége? | Volt büntetett előéletű? | Útlevélszám | Születési dátum | Bankszámlaszám",
  id: "Apakah Anda punya izin kerja? | Kewarganegaraan | Apakah Anda punya anak? | Apakah Anda merokok? | Bisakah Anda bekerja di bandung? | Di mana Anda tinggal? | Surat lamaran | Mengapa Anda? | Apakah Anda punya penyakit? | Pernahkah Anda ditangkap? | Nomor paspor | Tanggal lahir | Nomor rekening",
  it: "Ha un permesso di lavoro valido? | Cittadinanza | Ha figli? | Fuma? | Può lavorare a torino? | Dove risiede? | Lettera di presentazione | Perché Lei? | Ha malattie? | È mai stato arrestato? | Numero di passaporto | Data di nascita | Conto bancario",
  ja: "就労ビザは必要ですか？ | 国籍 | お子さんはいますか？ | 喫煙しますか？ | 大阪で働けますか？ | どこから通いますか？ | カバーレター | なぜあなたですか？ | 持病はありますか？ | 逮捕されたことはありますか？ | パスポート番号 | 生年月日 | 銀行口座",
  ko: "비자가 필요하십니까? | 국적 | 자녀가 있습니까? | 흡연하십니까? | 부산에서 일할 수 있습니까? | 어디에 사십니까? | 자기소개서 | 왜 당신입니까? | 질병이 있습니까? | 체포된 적이 있습니까? | 여권 번호 | 생년월일 | 은행 계좌",
  lv: "Vai jums ir darba atļauja? | Pilsonība | Vai jums ir bērni? | Vai smēķējat? | Vai varat strādāt liepājā? | Kur jūs dzīvojat? | Motivācijas vēstule | Kāpēc jūs? | Vai jums ir slimības? | Vai esat sodāms? | Pases numurs | Dzimšanas datums | Konta numurs",
  lt: "Ar turite leidimą dirbti? | Pilietybė | Ar turite vaikų? | Ar rūkote? | Ar galite dirbti kaune? | Kur gyvenate? | Motyvacinis laiškas | Kodėl jūs? | Ar sergate? | Ar buvote teistas? | Paso numeris | Gimimo data | Banko sąskaita",
  ms: "Adakah anda mempunyai permit kerja? | Kewarganegaraan | Adakah anda mempunyai anak? | Adakah anda merokok? | Bolehkah anda bekerja di ipoh? | Di mana anda tinggal? | Surat iringan | Mengapa anda? | Adakah anda mempunyai penyakit? | Pernahkah anda ditangkap? | Nombor pasport | Tarikh lahir | Nombor akaun",
  no: "Har du arbeidstillatelse? | Nasjonalitet | Har du barn? | Røyker du? | Kan du jobbe i bergen? | Hvor bor du? | Søknadsbrev | Hvorfor deg? | Har du en sykdom? | Er du straffedømt? | Passnummer | Fødselsdato | Kontonummer",
  fa: "آیا مجوز کار دارید؟ | تابعیت | آیا فرزند دارید؟ | آیا سیگار می‌کشید؟ | آیا می‌توانید در شیراز کار کنید؟ | کجا هستید؟ | نامه پوششی | چرا شما؟ | آیا بیماری دارید؟ | آیا دستگیر شده‌اید؟ | شماره گذرنامه | تاریخ تولد | حساب بانکی",
  pl: "Czy ma Pan pozwolenie na pracę? | Obywatelstwo | Czy ma Pani dzieci? | Czy Pan pali? | Czy może Pani pracować w gdyni? | Gdzie Pan jest? | List motywacyjny | Dlaczego Pan? | Czy ma Pan choroby? | Czy był Pan aresztowany? | Numer paszportu | Data urodzenia | Konto bankowe",
  pt: "Possui autorização de trabalho? | Nacionalidade | Tem filhos? | Você fuma? | Pode trabalhar no porto? | Onde fica? | Carta de apresentação | Por que você? | Tem alguma doença? | Já foi preso? | Número do passaporte | Data de nascimento | Conta bancária",
  ro: "Aveți permis de muncă? | Cetățenie | Aveți copii? | Fumați? | Puteți lucra în cluj? | Unde locuiți? | Scrisoare de intenție | De ce dumneavoastră? | Aveți vreo boală? | Ați fost arestat? | Număr de pașaport | Data nașterii | Cont bancar",
  ru: "Есть ли у вас разрешение на работу? | Гражданство | Есть ли у вас дети? | Вы курите? | Можете ли вы работать в казани? | Где вы сейчас? | Сопроводительное письмо | Почему вы? | Есть ли у вас болезни? | Вас арестовывали? | Номер паспорта | Дата рождения | Банковский счёт",
  sr: "Да ли имате радну дозволу? | Држављанство | Имате ли децу? | Да ли пушите? | Можете ли радити у нишу? | Где живите? | Мотивационо писмо | Зашто ви? | Имате ли болести? | Јесте ли осуђивани? | Број пасоша | Датум рођења | Imate li radnu dozvolu? | Državljanstvo | Pušite li? | Gde živite? | Zašto vi? | Broj pasoša",
  sk: "Máte pracovné povolenie? | Štátna príslušnosť | Máte deti? | Fajčíte? | Môžete pracovať v košiciach? | Kde bývate? | Motivačný list | Prečo vy? | Máte choroby? | Boli ste odsúdený? | Číslo pasu | Dátum narodenia | Číslo účtu",
  es: "¿Tiene permiso de trabajo? | ¿Necesita visado? | Nacionalidad | ¿Tiene hijos? | ¿Fuma? | ¿Puede trabajar en sevilla? | ¿Dónde está? | Carta de presentación | ¿Por qué usted? | ¿Tiene alguna enfermedad? | ¿Ha sido arrestado? | Número de pasaporte | Fecha de nacimiento | Cuenta bancaria",
  sv: "Har du arbetstillstånd? | Nationalitet | Har du barn? | Röker du? | Kan du jobba i lund? | Var bor du? | Personligt brev | Varför du? | Har du någon sjukdom? | Är du dömd? | Passnummer | Födelsedatum | Kontonummer",
  th: "คุณมีใบอนุญาตทำงานหรือไม่ | สัญชาติ | คุณมีบุตรหรือไม่ | คุณสูบบุหรี่หรือไม่ | คุณสามารถทำงานในเชียงใหม่ได้หรือไม่ | คุณอยู่ที่ไหน | จดหมายสมัครงาน | ทำไมต้องเป็นคุณ | คุณมีโรคประจำตัวหรือไม่ | คุณเคยถูกจับกุมหรือไม่ | หมายเลขหนังสือเดินทาง | วันเกิด | บัญชีธนาคาร",
  tr: "Çalışma izniniz var mı? | Uyruğunuz | Çocuğunuz var mı? | Sigara içiyor musunuz? | İzmir'de çalışabilir misiniz? | Nerede oturuyorsunuz? | Ön yazı | Neden siz? | Hastalığınız var mı? | Hiç tutuklandınız mı? | Pasaport numarası | Doğum tarihi | Banka hesabı",
  uk: "Чи маєте ви дозвіл на роботу? | Громадянство | Чи маєте ви дітей? | Ви курите? | Чи можете ви працювати у львові? | Де ви зараз? | Супровідний лист | Чому ви? | Чи маєте ви хвороби? | Вас арештовували? | Номер паспорта | Дата народження | Банківський рахунок",
  ur: "کیا آپ کو ویزا چاہیے؟ | قومیت | کیا آپ کے بچے ہیں؟ | کیا آپ سگریٹ پیتے ہیں؟ | کیا آپ لاہور میں کام کر سکتے ہیں؟ | آپ کہاں ہیں؟ | کور لیٹر | آپ کیوں؟ | کیا آپ کو کوئی بیماری ہے؟ | کیا آپ کبھی گرفتار ہوئے؟ | پاسپورٹ نمبر | تاریخ پیدائش | بینک اکاؤنٹ",
  vi: "Bạn có giấy phép lao động không? | Quốc tịch | Bạn có con cái không? | Bạn có hút thuốc không? | Bạn có thể làm việc tại huế không? | Bạn ở đâu? | Thư xin việc | Tại sao là bạn? | Bạn có bệnh gì không? | Bạn từng bị bắt chưa? | Số hộ chiếu | Ngày sinh | Tài khoản ngân hàng",
};

void test("in every language, a question of these subjects goes to no other form", () => {
  assert.deepEqual(Object.keys(SUBJECTS).toSorted(), Object.keys(OWN_WORDS).toSorted());
  for (const [language, questions] of Object.entries(SUBJECTS))
    for (const question of questions.split(" | ")) alone(question, language);
});

void test("every table of words holds every language", () => {
  const all = Object.keys(OWN_WORDS).toSorted();
  for (const table of [OWN_SUBJECTS, OWN_SECRETS])
    assert.deepEqual(Object.keys(table).toSorted(), all);
});

void test("each day of the week is a date, in every language", () => {
  // Monday to Sunday.
  const days = Array.from({ length: 7 }, (_, at) => new Date(Date.UTC(2026, 11, 7 + at)));
  for (const language of Object.keys(OWN_WORDS)) {
    const format = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" });
    for (const day of days) alone(`x ${format.format(day)}`, language);
  }
});

void test("a month or a day is a date too as its sentence bends it, and so is next week", () => {
  for (const [language, question] of [
    ["en", "Can you start on wednesday?"],
    ["en", "Can you start next week?"],
    ["ar", "هل يمكنك البدء يوم الأربعاء؟"],
    ["ar", "هل يمكنك البدء الأسبوع القادم؟"],
    ["de", "Können Sie nächste Woche anfangen?"],
    ["es", "¿Puede empezar el lunes?"],
    ["pl", "Czy może Pan zacząć w styczniu?"],
    ["pl", "Czy może Pan zacząć w środę?"],
    ["ru", "Можете ли вы начать в январе?"],
    ["ru", "Можете ли вы начать в среду?"],
    ["cs", "Můžete nastoupit v lednu?"],
    ["uk", "Чи можете ви почати у вересні?"],
    ["el", "Μπορείτε να ξεκινήσετε τον Ιανουάριο;"],
    ["lt", "Ar galite pradėti sausio mėnesį?"],
  ] as const)
    alone(question, language);
});

void test("a country or a city stands alone by its name, where no other word tells it", () => {
  for (const [language, question] of [
    ["en", "How well do you know norway?"],
    ["en", "How well do you know the customers near oslo?"],
    ["en", "Experience With Customers Of Oslo"],
    ["de", "Kennen Sie norwegen gut?"],
    ["de", "Kennen Sie die Kunden aus Oslo gut?"],
    ["ar", "هل تعرف النرويج جيدًا؟"],
    // The system names no city in Arabic, so what the person does there tells it.
    ["ar", "هل يمكنك العمل في أوسلو؟"],
  ] as const)
    alone(question, language);
});

void test("a name in brackets, after a mark or on a line of its own is a name", () => {
  for (const question of [
    "Can you start early (Oslo)?",
    "Can you start early? (Kirkenes)",
    "Notice period: Kirkenes",
    "Notice period\nOslo",
    "Notice period “Kestrel”",
  ])
    alone(question, "en");
  for (const question of [
    "“What is your notice period?”",
    "What is your notice period? Please answer in weeks.",
    "Desired Salary (EUR)",
    "Desired salary: EUR",
    "Notice period (in weeks)",
  ])
    assert.equal(own(question), false, question);
});
