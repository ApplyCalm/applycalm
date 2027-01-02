// Words of a form that ask nothing, in the languages whose thank-you pages ApplyCalm reads
// (ARCHITECTURE §12): which part of an answer goes in a field, how to answer, and "Choose your …".
// Each only sends the search for a field's question further out, so more of them hide no question.
// Words with an odd character are none of these, so the guard still sees it (guard/odd.ts).
import { withCyrillicI } from "./guard/cyrillic-i.ts";
import { holdsOdd } from "./guard/odd.ts";

/** `text` with no accents, vowel marks, direction marks or marks of a required field. */
const bare = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Mn}|\p{Cf}|[*✱＊ـ]/gu, "")
    .toLowerCase()
    // As the guard's own lists read the two (guard/fold.ts).
    .replaceAll("и", "і")
    .trim();

const squashed = (text: string) => bare(text).replaceAll(/\s/g, "");
const listOf = (...lines: readonly string[]) =>
  new Set(lines.flatMap((line) => line.split("|")).map(squashed));

/** A day, a month, a year, a date and a number, as each language names the part of an answer. */
const PARTS = listOf(
  "Tag|Monat|Jahr|Datum|Nummer|Nr|TT|JJ|JJJJ|TTMMJJJJ",
  "jour|mois|année|an|numéro|n|jj|aa|aaaa",
  "día|mes|año|fecha|número|núm|dia|ano|data|giorno|mese|anno|numero|gg",
  "zi|ziua|lună|luna|an|anul|număr|zz|ll",
  "dag|maand|jaar|månad|år|måned|dato|nummer|datum",
  "päivä|kuukausi|vuosi|päivämäärä|numero|pp|kk|vv|vvvv",
  "dzień|miesiąc|rok|data|numer|rr|rrrr|den|měsíc|číslo|deň|mesiac|dátum",
  "nap|hónap|év|szám|éé|éééé|hh|nn",
  "dan|mjesec|mesec|godina|broj|дан|месец|година|број|gggg|дд|мм|гг|гггг",
  "ден|дата|номер|число|день|месяц|год|місяць|рік|рр|рррр",
  "ημέρα|μέρα|μήνας|έτος|χρόνος|ημερομηνία|αριθμός|μμ|ηη|εε|εεεε|χχχχ",
  "gün|ay|yıl|tarih|numara|no|aa|yy|yyyy",
  "il|tarix|nömrə|iiii",
  "יום|חודש|שנה|תאריך|מספר",
  "روز|ماه|سال|تاریخ|شماره|دن|مہینہ|مہینا|نمبر",
  "दिन|महीना|माह|वर्ष|साल|तारीख|तारीख़|दिनांक|संख्या|नंबर",
  "দিন|মাস|বছর|তারিখ|নম্বর|সংখ্যা",
  "hari|bulan|tahun|tanggal|tarikh|nomor|nombor|tgl|hh|bb|tttt",
  "ngày|tháng|năm|số",
  "วัน|วันที่|เดือน|ปี|หมายเลข|เลขที่",
  "年|月|日|年月日|日付|番号|西暦|yyyy年mm月dd日|日期|号码|號碼|号|號",
  "년|월|일|연도|년도|날짜|번호|연월일|년월일",
);

/** Whole lines that say how to answer: choose, choose an option, type here, your answer, and so on. */
const HOW = listOf(
  "bitte wählen|bitte auswählen|auswählen|wählen|bitte wählen sie|bitte wählen sie aus|option auswählen|auswahl|bitte eingeben|hier eingeben|ihre antwort|deine antwort|pflichtfeld|erforderlich|optional|freiwillig",
  "sélectionner|sélectionnez|veuillez sélectionner|choisir|choisissez|veuillez choisir|sélectionnez une option|choisissez une option|saisir ici|saisissez ici|votre réponse|obligatoire|requis|facultatif|optionnel",
  "seleccionar|seleccione|selecciona|seleccione una opción|selecciona una opción|elija|elige|elija una opción|elige una opción|escriba aquí|escribe aquí|su respuesta|tu respuesta|obligatorio|requerido|opcional",
  "selecionar|selecione|selecione uma opção|escolha|escolha uma opção|digite aqui|escreva aqui|sua resposta|a sua resposta|obrigatório|opcional",
  "seleziona|selezionare|seleziona un'opzione|scegli|scegli un'opzione|scrivi qui|la tua risposta|la sua risposta|obbligatorio|facoltativo|opzionale",
  "selectați|selectează|selectați o opțiune|selectează o opțiune|alegeți|alege|scrieți aici|răspunsul dumneavoastră|răspunsul tău|obligatoriu|opțional",
  "selecteer|selecteer een optie|kies|kies een optie|maak een keuze|typ hier|uw antwoord|jouw antwoord|je antwoord|verplicht|optioneel",
  "välj|välj ett alternativ|välj alternativ|skriv här|ditt svar|obligatoriskt|obligatorisk|valfritt|frivilligt",
  "velg|velg et alternativ|vælg|vælg en mulighed|skriv her|ditt svar|dit svar|obligatorisk|påkrevd|påkrævet|valgfritt|valgfri|valgfrit",
  "valitse|valitse vaihtoehto|kirjoita tähän|vastauksesi|pakollinen|valinnainen|vapaaehtoinen",
  "wybierz|wybierz opcję|proszę wybrać|wpisz tutaj|twoja odpowiedź|wymagane|pole wymagane|opcjonalne",
  "vyberte|vyberte možnost|vyberte možnosť|zvolte|zvoľte|vaše odpověď|vaša odpoveď|pište sem|píšte sem|povinné|povinné pole|nepovinné|volitelné|voliteľné",
  "válasszon|válassz|kérjük válasszon|kérjük, válasszon|írjon ide|az ön válasza|kötelező|nem kötelező|opcionális",
  "odaberite|izaberite|odaberite opciju|izaberite opciju|upišite ovdje|unesite ovde|vaš odgovor|obavezno|obvezno|neobavezno|opciono|одаберите|изаберите|изаберите опцију|ваш одговор|обавезно|необавезно",
  "изберете|моля изберете|моля, изберете|изберете опция|пишете тук|вашият отговор|задължително|незадължително|по избор",
  "выберите|выбрать|выберите вариант|введите здесь|ваш ответ|обязательно|обязательное поле|необязательно",
  "виберіть|оберіть|вибрати|обрати|виберіть варіант|оберіть варіант|введіть тут|ваша відповідь|обов'язково|обов’язково|необов'язково|необов’язково",
  "επιλέξτε|επιλογή|παρακαλώ επιλέξτε|επιλέξτε μια επιλογή|γράψτε εδώ|η απάντησή σας|υποχρεωτικό|προαιρετικό",
  "seçiniz|seçin|lütfen seçiniz|lütfen seçin|bir seçenek seçin|buraya yazın|yanıtınız|cevabınız|zorunlu|isteğe bağlı",
  "בחר|בחרי|בחרו|נא לבחור|יש לבחור|בחר אפשרות|בחרו אפשרות|הקלד כאן|הקלידו כאן|תשובתך|התשובה שלך|חובה|שדה חובה|רשות|אופציונלי",
  "انتخاب کنید|لطفا انتخاب کنید|یک گزینه انتخاب کنید|یک گزینه را انتخاب کنید|اینجا بنویسید|پاسخ شما|الزامی|ضروری|منتخب کریں|براہ کرم منتخب کریں|یہاں لکھیں|آپ کا جواب|لازمی",
  "चुनें|कृपया चुनें|एक विकल्प चुनें|यहाँ लिखें|यहां लिखें|आपका उत्तर|आपका जवाब|अनिवार्य|आवश्यक|वैकल्पिक",
  "নির্বাচন করুন|অনুগ্রহ করে নির্বাচন করুন|বেছে নিন|এখানে লিখুন|আপনার উত্তর|আবশ্যক|বাধ্যতামূলক|ঐচ্ছিক",
  "pilih|silakan pilih|sila pilih|pilih salah satu|pilih opsi|pilih satu pilihan|ketik di sini|taip di sini|jawaban anda|jawapan anda|wajib|wajib diisi|opsional|pilihan",
  "chọn|vui lòng chọn|hãy chọn|chọn một tùy chọn|nhập tại đây|câu trả lời của bạn|bắt buộc|không bắt buộc|tùy chọn",
  "เลือก|กรุณาเลือก|โปรดเลือก|เลือกตัวเลือก|พิมพ์ที่นี่|คำตอบของคุณ|จำเป็น|ไม่บังคับ",
  "選択|選択してください|お選びください|選んでください|ご選択ください|入力してください|ここに入力|回答を入力|必須|任意",
  "请选择|選擇|请选择一项|請選擇|选择|请输入|請輸入|在此输入|在此輸入|您的回答|你的回答|必填|必選|必选|选填|選填|可选",
  "선택|선택하세요|선택해 주세요|선택해주세요|선택하십시오|입력하세요|입력해 주세요|입력해주세요|여기에 입력|답변|필수|선택사항|선택 사항",
);

// Languages that put the verb first, then those that put it last.
const CHOOSE_FIRST = [
  "(?:bitte )?(?:wahlen|wahle|auswahlen)|(?:veuillez )?(?:selectionne[rz]|choisi(?:r|ssez))",
  "(?:por favor,? )?(?:seleccion[ae]r?|elij[ae]|elige|selecion[ae]r?|escolh[ae]r?)|(?:si prega di )?(?:seleziona(?:re)?|sceglie?(?:re)?)",
  "(?:va rugam sa )?(?:selecta(?:ti|ți)|selecteaza|alege(?:ti)?)|kies|selecteer|valj|velg|vælg|valitse",
  "(?:prosze )?(?:wybierz|wybrac)|(?:prosim )?(?:vyberte|zvolte)|(?:kerjuk,? )?valassz(?:on|a)?",
  "(?:molimo )?(?:odaberite|izaberite|одаберите|изаберите)|(?:моля,? )?изберете|(?:пожалуиста,? )?выберите",
  "(?:будь ласка,? )?(?:виберіть|оберіть)|(?:παρακαλω )?επιλεξτε|(?:נא )?(?:בחרו?|בחרי|לבחור)",
  "(?:silakan |sila )?pilih|(?:vui long |hay )?chon|(?:กรณา|โปรด)?เลอก|(?:请|請)?(?:选择|選擇|勾选|勾選)",
];
const CHOOSE_LAST = [
  "sec(?:in|iniz)|انتخاب ?کنید|منتخب ?کریں|चुनें|নির্বাচন ?করুন|বেছে ?নিন",
  "(?:選択|お選び|ご選択|選んで)(?:して)?(?:ください|下さい)|선택(?:하세요|해 ?주세요|하십시오)",
];
const eitherOf = (words: readonly string[]) => `(?:${words.map(bare).join("|")})`;
const CHOOSES = new RegExp(
  `^${eitherOf(CHOOSE_FIRST)}(?![\\p{L}\\p{M}])|^(?:请|請)?(?:选择|選擇|勾选|勾選)|^(?:กรณา|โปรด)?เลอก|${eitherOf(CHOOSE_LAST)}[\\s.…。:：]*$`,
  "u",
);

/** Whether `word` names only a part of an answer, as "Monat" and "年" do. */
export const isPart = (word: string) => PARTS.has(squashed(word)) && !holdsOdd(word);

// The same in English and Arabic, whose words for a part the guard's own lists hold too.
const PART =
  /^(?:day|month|year|date|expiry|dd|mm|yy(?:yy)?|number|num|no|(?:ال)?(?:يوم|شهر|سن[ةه]|عام|رقم|تاريخ|انتهاء))$/i;

/** Whether `word` names only a part of an answer, in English, in Arabic or as `isPart` tells. */
export const isAnyPart = (word: string) =>
  isPart(word) || (word.match(/[\p{L}\p{N}]+/gu) ?? []).every((part) => PART.test(part));

/** `text` up to the marks at its end that `ends` takes. A pattern would take ages over many of them. */
export function lessEnd(text: string, ends: RegExp): string {
  let end = text.length;
  while (end > 0 && ends.test(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

/** Whether `words` as a whole say only how to answer, as "Bitte wählen" does. */
export const onlyHow = (words: string) =>
  !holdsOdd(words) &&
  HOW.has(squashed(lessEnd(words.replace(/^[-–—\s(（【]+/u, ""), /[-–—\s.…。:：)）】]/u)));

/** Whether `words` say what to choose, as "Wählen Sie Ihr Jahr" under "Geburtsjahr" does. */
export const saysChoose = (words: string) => CHOOSES.test(bare(words)) && !holdsOdd(words);

// The same in English and Arabic, with the words a question under "Year of birth" starts with.
const CHOOSE =
  /^\s*(?:(?:please|يرجى|الرجاء)\s+)?(?:select|choose|pick|tick|check|mark|indicate|اختر|اختاري?|اختيار|حدد|حددي|تحديد)(?![\p{L}\p{M}])/iu;

/** Whether `text` starts by saying what to choose, in any language. */
export const asksToChoose = (text: string): boolean =>
  CHOOSE.test(text) || saysChoose(withCyrillicI(text));
