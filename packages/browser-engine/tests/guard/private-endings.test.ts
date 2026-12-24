// A private field's words with what their language joins to them: a possessive, a case, a particle,
// an article or a preposition (ARCHITECTURE §4.4). Each row holds, for one language, a password, an
// identity number, a bank account, a card and a date of birth.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPersonsField } from "../../src/guard/odd.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

const ENDED: Readonly<Record<string, string>> = {
  Persian:
    "رمز عبورتان چیست؟ | رمز\u200cعبورتان چیست؟ | رمز عبور\u200cتان را بنویسید | رمزهای عبور | گذرواژه\u200cام | گذرواژه‌تان | کلمه عبورت | کد ملی\u200cتان | کد ملی‌ام | شماره ملیتان | شماره شناسنامه‌تان | حساب بانکی\u200cتان | حساب\u200cهای بانکی | شماره حسابتان | شماره حساب‌تان | شماره کارتتان | شماره کارت‌تان | کارت بانکیتان | تاریخ تولدتان | تاریخ تولد\u200cتان | تاریخ تولدت | سال تولدتان | شماره گذرنامه‌تان | گذرنامه‌تان چه شماره‌ای دارد",
  Urdu: "پاس ورڈز | پاسورڈز | شناختی کارڈز کے نمبر | بینک اکاؤنٹس | اکاؤنٹس کے نمبر | کریڈٹ کارڈز | پیدائشی تاریخ | تاریخِ پیدائش",
  Arabic:
    "كلمة مرورك | كلمة مروركم | وكلمة السر | كلمات المرور | بكلمة المرور | لكلمة المرور | رقمك القومي | رقمكم القومي | ورقمك الوطني | رقم هويتك | رقم هويتكم | برقم الهوية | حسابك البنكي | حسابكم المصرفي | رقم حسابك | رقم حسابكم | لحسابك البنكي | رقم بطاقتك | بطاقتك الائتمانية | بطاقتكم البنكية | وبطاقتك البنكية | تاريخ ميلادك | تاريخ ميلادكم | بتاريخ ميلادك | تاريخ ولادتك | رقم جواز سفرك | رقم جوازك",
  Hebrew:
    "סיסמתך | סיסמתכם | והסיסמה | בסיסמה | לסיסמה | סיסמאות | הסיסמה שלך | תעודת זהותך | מספר זהותך | מספר תעודת הזהות | בתעודת הזהות | חשבון הבנק שלך | חשבונך בבנק | מספר חשבונך | מספר החשבון | כרטיסי אשראי | כרטיס האשראי שלך | מספר כרטיסך | לכרטיס האשראי | תאריך לידתך | בתאריך הלידה | ותאריך לידה | מספר דרכונך",
  Turkish:
    "Şifreniz nedir? | Parolanız | Parolanızı yazın | Parolanızın aynısı | Parolamı | Kimlik numaranızı girin | TC kimliğiniz | Kimliğinizin numarası | Banka hesabınız | Banka hesabınızın numarası | Hesap numaranızı | IBAN'ınız | Kredi kartınızın numarası | Banka kartınızı | Kart numaranızı | Doğum tarihinizi | Doğum gününüz | Doğum yılınızı | Pasaportunuzun numarası",
  Azerbaijani:
    "Parol | Parolunuz | Parolunuzu yazın | Şifrəniz | Şifrənizi daxil edin | FİN kodunuz | Şəxsiyyət vəsiqənizin nömrəsi | VÖEN | Bank hesabınız | Bank hesabınızın nömrəsi | Hesab nömrənizi | Kart nömrəniz | Kredit kartınızın nömrəsi | Doğum tarixiniz | Doğum tarixinizi yazın | Doğulduğunuz tarix | Pasportunuzun nömrəsi",
  Finnish:
    "Salasananne | Salasanasi | Salasanaanne | Henkilötunnuksesi | Henkilötunnuksenne | Hetusi | Pankkitilisi | Pankkitilinne numero | Tilisi numero | Tilinumeronne | Pankkisi nimi | Pankkikorttisi | Korttisi numero | Luottokorttinne | Syntymäaikasi | Syntymäaikanne | Syntymäpäivänne | Passisi numero | Passinne numero",
  Estonian:
    "Parool | Parooli | Teie parooliga | Salasõna | Salasõnaga | Isikukood | Isikukoodi | Teie isikukoodiga | Pangakonto | Pangakontole | Kontonumbri | Pangakaardi | Krediitkaardile | Kaardi numbrit | Sünniaeg | Sünniajaga | Sünnikuupäeva | Sünnipäevaks | Passi numbrit | Juhiloa number",
  Hungarian:
    "Jelszava | Jelszavát | Jelszavad | Személyi igazolványának száma | Személyi igazolványod száma | Személyi számát | Adóazonosító jelét | Bankszámlája | Bankszámláját | Bankszámlájának száma | Számlaszámát | Számlájának száma | Bankjának neve | Bankkártyájának száma | Bankkártyádat | Kártyádnak a száma | Születési dátumát | Születési idejét | Születésnapját | Útlevelének száma | Útleveled száma",
  Korean:
    "암호를 입력하세요 | 암호는 무엇입니까? | 암호가 무엇인가요? | 비밀번호를 | 비밀번호는? | 주민등록번호를 | 주민등록의 번호 | 은행의 계좌 | 은행 계좌를 | 계좌의 번호를 | 신용 카드를 | 카드의 번호는? | 생년월일은? | 생년월일을 | 생년과 월일 | 생일이 언제인가요? | 여권의 번호를",
  Japanese:
    "パスワードは | パスワードを | 銀行の口座 | 口座の番号を | 銀行の名前 | カードの番号は | クレジットのカード | 生まれた年月日 | 誕生の日 | 個人の番号",
  Hindi:
    "पासवर्ड का | पासवर्डों | पासवर्डको | आधार के नंबर | पहचान पत्र का नंबर | पहचानपत्र संख्या | बैंक के खाते | बैंक खातों | खाते की संख्या | क्रेडिट कार्डों | क्रेडिट कार्ड का नंबर | कार्ड के नंबर | जन्मतिथि को | जन्म की तिथि | जन्मदिनांक",
  Bengali:
    "পাসওয়ার্ডটি | পাসওয়ার্ডের | পাসওয়ার্ডে | জাতীয় পরিচয়পত্রের নম্বর | এনআইডির নম্বর | এনআইডি নম্বরটি | ব্যাংক অ্যাকাউন্টের নম্বর | ব্যাংকের অ্যাকাউন্ট | ব্যাংক হিসাবের | অ্যাকাউন্ট নম্বরটি | ক্রেডিট কার্ডের নম্বর | কার্ড নম্বরটি | কার্ডটির নম্বর | জন্মতারিখটি | জন্ম তারিখের | জন্মের তারিখটি | পাসপোর্টের নম্বরটি",
  Russian:
    "Паролем | О пароле | Ваших паролей | Номером снилса | Идентификационного номера | Серию и номер паспорта | Номером паспорта | Паспортных данных | Удостоверением личности номер | Банковском счете | Банковским счетом | Банковских счетов | Номера счёта | Банковских реквизитов | Кредитную карту | Банковской картой | Номером карты | Номер вашей карты | Дате рождения | Датой рождения | Датах рождения | Днём рождения | Годом рождения",
  Ukrainian:
    "Паролем | Паролі | Ідентифікаційного коду | Ідентифікаційним кодом | Податкового номера | Номером паспорта | Паспортних даних | Банківським рахунком | Банківському рахунку | Номера рахунку | Кредитну картку | Банківською карткою | Номером картки | Датою народження | Даті народження | Днем народження | Роком народження",
  Polish:
    "Hasłem | Hasłu | Twoim haśle | Peselem | Peselu | Dowodem osobistym nr | Numerem dowodu | Numeru dowodu osobistego | Kontem bankowym | Koncie bankowym | Kontu bankowemu | Rachunkiem bankowym | Numerem konta | Numeru rachunku | Kartą kredytową | Karcie kredytowej | Numerem karty | Datą urodzenia | Dacie urodzenia | Dniem urodzenia | Roku urodzenia | Numerem paszportu",
  Czech:
    "Heslem | Hesle | Hesel | Rodným číslem | Rodnému číslu | Občanským průkazem číslo | Číslem občanského průkazu | Bankovním účtem | Bankovnímu účtu | Číslem účtu | Čísle účtu | Kreditní kartou | Platební kartu | Číslem karty | Datem narození | Datu narození | Dnem narození | Rokem narození | Číslem pasu",
  Slovak:
    "Heslom | Hesle | Hesiel | Rodným číslom | Rodnému číslu | Občianskym preukazom číslo | Bankovým účtom | Bankovému účtu | Číslom účtu | Kreditnou kartou | Platobnú kartu | Číslom karty | Dátumom narodenia | Dátume narodenia | Dňom narodenia | Rokom narodenia | Číslom pasu",
  Croatian:
    "Lozinkom | Zaporkom | Oiba | Oibom | Osobnim identifikacijskim brojem | Osobnog identifikacijskog broja | Matičnim brojem građana | Bankovnim računom | Bankovnom računu | Brojem računa | Broja računa | Kreditnom karticom | Kreditnu karticu | Brojem kartice | Datumom rođenja | Datuma rođenja | Danom rođenja | Godinom rođenja | Brojem putovnice",
  Serbian:
    "Лозинком | Јединственим матичним бројем | Матичног броја | Банковним рачуном | Банковног рачуна | Бројем рачуна | Кредитном картицом | Кредитну картицу | Бројем картице | Датумом рођења | Датума рођења | Lozinkom | Matičnim brojem | Matičnog broja | Bankovnim računom | Brojem računa | Kreditnom karticom | Brojem kartice | Datumom rođenja | Datuma rođenja",
  Bulgarian:
    "Паролата | Пароли | Егн-то | ЕГН-то ви | Единния граждански номер | Единният граждански номер | Данъчния номер | Банковата сметка | Банковата ви сметка | Банковите данни | Номера на сметката | Кредитната карта | Кредитната ви карта | Номера на картата | Датата на раждане | Рождената дата | Рождената ви дата | Годината на раждане | Номера на паспорта",
  Lithuanian:
    "Slaptažodis | Slaptažodžio | Slaptažodį | Slaptažodžiu | Asmens kodas | Asmens kodo | Asmens kodą | Asmens kodu | Banko sąskaita | Banko sąskaitos | Banko sąskaitą | Sąskaitos numerį | Sąskaitos numeriu | Banko kortelę | Kortelės numerio | Kredito kortele | Gimimo data | Gimimo datą | Gimimo datos | Gimimo metus | Paso numerį",
  Latvian:
    "Parole | Paroli | Paroles | Parolē | Personas kods | Personas kodu | Personas koda | Personas kodā | Bankas konts | Bankas kontu | Bankas konta | Konta numuru | Konta numurā | Bankas kartes | Kredītkarti | Kartes numuru | Kartes numura | Dzimšanas datums | Dzimšanas datumu | Dzimšanas datuma | Dzimšanas gadu | Pases numuru",
  Greek:
    "Κωδικού πρόσβασης | Κωδικούς πρόσβασης | Τον κωδικό σας πρόσβασης | Αριθμού φορολογικού μητρώου | Αριθμό ταυτότητας | Τραπεζικό λογαριασμό | Τραπεζικούς λογαριασμούς | Αριθμού λογαριασμού | Αριθμό του λογαριασμού σας | Πιστωτικές κάρτες | Πιστωτικών καρτών | Αριθμό κάρτας | Αριθμού κάρτας | Ημερομηνίας γέννησης | Ημερομηνία γέννησής σας | Ημερομηνία της γέννησής σας | Έτους γέννησης | Αριθμό διαβατηρίου",
  Romanian:
    "Parolei | Parolele | Parola dvs. | CNP-ul | CNP-ului | CNP-ul dvs. | Codului numeric personal | Contului bancar | Conturile bancare | Numărului de cont | Numărului contului | Cardului de credit | Cardurile de credit | Numărului cardului | Datei nașterii | Data dvs. de naștere | Datele nașterii | Numărul pașaportului",
  Indonesian:
    "Kata sandimu | Kata sandinya | Sandimu | KTP-mu | NIK-mu | Nomor KTP-nya | Rekening bankmu | Nomor rekeningmu | Nomor rekeningku | Kartu kreditmu | Nomor kartumu | Tanggal lahirmu | Tanggal lahirnya | Paspormu nomor",
  Malay:
    "Kata laluanmu | Kad pengenalanmu | Nombor MyKad-mu | Akaun bankmu | Nombor akaunmu | Kad kreditmu | Nombor kadnya | Tarikh lahirmu | Nombor pasportmu",
  Swedish:
    "Lösenordet | Personnumret | Personnumrets | Bankkontot | Kontots nummer | Kontonumret | Kreditkortet | Kortets nummer | Kortnumret | Födelsedatumet | Passets nummer",
  Danish:
    "Adgangskoden | Personnummeret | CPR-nummeret | Bankkontoen | Kontoens nummer | Kontonummeret | Kreditkortet | Kortets nummer | Fødselsdatoen | Passets nummer",
  Norwegian:
    "Passordet | Fødselsnummeret | Personnummeret | Bankkontoen | Kontoens nummer | Kontonummeret | Kredittkortet | Kortets nummer | Fødselsdatoen | Passets nummer",
  German:
    "Passworts | Passwörter | Steuernummern | Kontonummern | Kontos Nummer | Bankkonten | Kreditkarten | Geburtsdatums | Geburtsdaten | Reisepasses Nummer",
  Dutch:
    "Wachtwoorden | BSN's | Burgerservicenummers | Bankrekeningen | Nummers van rekeningen | Kaarten nummer | Geboortedata | Geboortedatums",
  Spanish:
    "Contraseñas | Números de cuenta | Cuentas bancarias | Tarjetas de crédito | Números de tarjeta | Fechas de nacimiento | Números de pasaporte | Documentos de identidad",
  Portuguese:
    "Senhas | Números de conta | Contas bancárias | Cartões de crédito | Números de cartão | Datas de nascimento | Números de passaporte | Documentos de identidade",
  French:
    "Mots de passe | Numéros de compte | Comptes bancaires | Cartes de crédit | Numéros de carte | Dates de naissance | Numéros de passeport | Pièces d'identité numéro",
  Italian:
    "Parole d'ordine | Conti correnti | Numeri di conto | Carte di credito | Numeri di carta | Date di nascita | Numeri di passaporto | Codici fiscali",
};

for (const [language, labels] of Object.entries(ENDED))
  void test(`${language}: a private word is the person's with what its language joins to it`, () => {
    const read = labels.split(" | ").filter((name) => !isSensitive({ name, role: "textbox" }));
    assert.deepEqual(read, []);
  });

const ORDINARY =
  "Pasta | Pasos | Karta pracy | Broj računara | Broj računala | Računar | Počet účastníků | Dates of travel | Paradas | Паспортный стол как место работы | Паровая машина | Номера телефонов | Datum početka rada | Data rozpoczęcia pracy | Дата начала работы | Дата выхода | Karta Polaka | Kartoteka | Kontakt | Kontakty | Kontakti | Kontaktne osobe | Kontrakt | Číslo domu | Číslem popisným | Τηλέφωνο σας | Ημερομηνία έναρξης | Αριθμό τηλεφώνου | Data începerii | Numărul de telefon | Kode pos | Nomor teleponmu | Puhelinnumerosi | Osoitteenne | Telefonszámát | Lakcímét | 전화번호를 | 이름은? | 주소를 | 암호화 경험 | 電話の番号 | 会社の名前 | फ़ोन का नंबर | ফোন নম্বরটি | शिक्षा के वर्ष | شماره تلفنتان | آدرستان | نامتان | رقم هاتفك | عنوانك | تاريخ التخرج | טלפון שלך | מספר הטלפון שלך | כתובתך | Telefon numaranızı | Adresiniz | İş yerinizin adresi | Ünvanınız | Telefoninumbri | Aadressi | Telefono numerį | Adresą | Tālruņa numuru | Adresi | Kontaktnummer | Kontorets adresse | Datos de contacto | Cuentas de clientes gestionadas | Comptes clients gérés | Conti economici | Dates de disponibilité";

void test("another field's words stay the agent's, whatever their endings", () => {
  const taken = ORDINARY.split(" | ").filter((name) => isPersonsField({ name, role: "textbox" }));
  assert.deepEqual(taken, []);
});
