// Which words of a button say that it takes a file of this computer, in every language the guard has
// words for. The labels are written as pages show them, apart from the guard's own table, so a
// person who reads the language can check each one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends, onlyTakesFile, takesFile } from "../../src/guard/files.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { TAKES_WORDS } from "../../src/guard/takes-words.ts";

// Upload, choose a file or add a CV, and then load more, delete the file and choose a country.
const LABELS: Record<string, readonly [takes: string, not: string]> = {
  Azerbaijani: ["Yüklə | Fayl seçin | CV yükləyin", "Faylı sil | Ölkə seçin"],
  Bengali: ["আপলোড | সিভি আপলোড করুন | ফাইল নির্বাচন করুন", "ফাইল মুছুন | দেশ নির্বাচন করুন"],
  Bulgarian: [
    "Прикачи файл | Качете автобиография | Избор на файл",
    "Изтрий файла | Избери държава",
  ],
  Chinese: ["上传简历 | 上傳履歷 | 选择文件 | 上传", "删除文件 | 选择国家 | 加载更多"],
  Croatian: [
    "Priloži životopis | Učitaj datoteku | Odaberi datoteku",
    "Učitaj više | Odaberi državu",
  ],
  Czech: ["Nahrát životopis | Vybrat soubor | Přiložit", "Smazat soubor | Vyberte zemi"],
  Danish: ["Vedhæft CV | Vælg fil | Upload dit CV", "Slet fil | Vælg land"],
  Dutch: ["Bestand kiezen | CV uploaden | Bladeren", "Bestand verwijderen | Kies een land"],
  Estonian: ["Laadi üles | Laadi CV üles | Vali fail", "Kustuta fail | Vali riik"],
  Finnish: ["Lataa ansioluettelo | Valitse tiedosto | Selaa", "Lataa lisää | Valitse maa"],
  French: [
    "Télécharger votre CV | Joindre un fichier | Choisir un fichier | Parcourir | Déposez votre CV ici",
    "Nous joindre | Télécharger le modèle de CV | Télécharger la fiche du document | Choisir un pays",
  ],
  German: [
    "Dateien hochladen | Datei auswählen | Lebenslauf hochladen | Laden Sie Ihren Lebenslauf hoch | Bewerbungsunterlagen hochladen | Durchsuchen...",
    "Datei löschen | Land auswählen | Lebenslauf herunterladen | Mehr laden | Anmelden und Lebenslauf hochladen",
  ],
  Greek: ["Ανέβασμα βιογραφικού | Επιλογή αρχείου | Επισύναψη", "Διαγραφή αρχείου | Επιλογή χώρας"],
  Hebrew: ["העלאת קורות חיים | בחר קובץ | צרף קובץ", "מחק קובץ | בחר מדינה"],
  Hindi: ["रिज्यूमे अपलोड करें | फ़ाइल चुनें", "फ़ाइल हटाएं | देश चुनें"],
  Hungarian: [
    "Önéletrajz feltöltése | Fájl kiválasztása | Tallózás",
    "Fájl törlése | Válasszon országot",
  ],
  Indonesian: ["Unggah CV | Pilih file | Lampirkan berkas", "Hapus file | Pilih negara"],
  Italian: ["Carica CV | Scegli file | Allega curriculum | Sfoglia", "Carica altri | Scegli paese"],
  Japanese: ["ファイルを選択 | 履歴書をアップロード | 参照", "ファイルを削除 | 国を選択"],
  Korean: ["이력서 업로드 | 파일 선택 | 파일 첨부", "파일 삭제 | 국가 선택"],
  Latvian: ["Augšupielādēt CV | Pievienot failu", "Dzēst failu | Izvēlieties valsti"],
  Lithuanian: ["Įkelti CV | Pasirinkti failą", "Ištrinti failą | Pasirinkite šalį"],
  Malay: ["Muat naik resume | Pilih fail", "Padam fail | Pilih negara"],
  Norwegian: ["Last opp CV | Velg fil | Legg ved fil", "Slett fil | Last ned fil | Velg land"],
  Persian: ["آپلود رزومه | انتخاب فایل | بارگذاری فایل", "حذف فایل | انتخاب کشور"],
  Polish: ["Załącz CV | Wybierz plik | Dodaj plik | Przeglądaj", "Dołącz do nas | Usuń plik"],
  Portuguese: [
    "Anexar currículo | Escolher arquivo | Carregar ficheiro",
    "Carregar mais | Escolha o país",
  ],
  Romanian: ["Încarcă CV | Alege fișier | Atașează fișierul", "Încarcă mai multe | Alege țara"],
  Russian: [
    "Загрузить резюме | Выберите файл | Прикрепить файл | Обзор",
    "Загрузить ещё | Удалить файл",
  ],
  Serbian: ["Отпреми биографију | Изабери фајл | Otpremi CV", "Obriši fajl | Изабери државу"],
  Slovak: ["Nahrať životopis | Vybrať súbor", "Odstrániť súbor | Vyberte krajinu"],
  Spanish: [
    "Subir CV | Adjuntar archivo | Seleccionar archivo | Examinar... | Cargar currículum",
    "Cargar más | Eliminar archivo | Seleccione un país",
  ],
  Swedish: ["Ladda upp CV | Välj fil | Bifoga fil", "Ta bort fil | Ladda ner fil | Välj land"],
  Thai: ["อัปโหลดเรซูเม่ | เลือกไฟล์ | แนบไฟล์", "ลบไฟล์ | เลือกประเทศ"],
  Turkish: ["Dosya yükle | Dosya seçin | CV yükleyin | Gözat", "Daha fazla yükle | Dosyayı sil"],
  Ukrainian: [
    "Завантажити резюме | Оберіть файл | Прикріпити файл",
    "Видалити файл | Виберіть країну",
  ],
  Urdu: ["سی وی اپ لوڈ کریں | فائل منتخب کریں", "فائل حذف کریں | ملک منتخب کریں"],
  Vietnamese: [
    "Tải lên CV | Tải CV lên | Chọn tệp | Đính kèm",
    "Tải CV mẫu | Xóa tệp | Chọn quốc gia",
  ],
};
const each = (labels: string) => labels.split(" | ");

void test("each language with a table has words that ask for a file, and labels here", () => {
  const languages = LANGUAGES.map(({ language }) => language).toSorted();
  assert.deepEqual(TAKES_WORDS.map(({ language }) => language).toSorted(), languages);
  assert.deepEqual(Object.keys(LABELS).toSorted(), languages);
});

void test("a button that takes a file is told in every language", () => {
  const wrong = Object.values(LABELS).flatMap(([takes]) =>
    each(takes).filter(
      (name) => !onlyTakesFile(name) || alsoSends(name) || namesSending(name, "button"),
    ),
  );
  assert.deepEqual(wrong, []);
});

void test("one that loads more, deletes a file or chooses something else is not", () => {
  const wrong = Object.values(LABELS).flatMap(([, not]) => each(not).filter(takesFile));
  assert.deepEqual(wrong, []);
});

void test("every phrase of the table asks for a file, alone or beside a CV", () => {
  const wrong = TAKES_WORDS.flatMap(({ takes, picks }) =>
    [
      ...phrasesOf(takes).map((text) => text.replace("=", "")),
      ...phrasesOf(picks).map((text) => `${text} CV`),
    ].filter((name) => !onlyTakesFile(name)),
  );
  assert.deepEqual(wrong, []);
});

void test("one that also sends, signs in or goes a step on is not", () => {
  for (const name of [
    "Lebenslauf hochladen und absenden",
    "Lebenslauf hochladen und bewerben",
    "Subir CV y enviar",
    "Télécharger mon CV et postuler",
    "Weiter und Datei hochladen",
    "Se connecter pour joindre un CV",
    "Mit LinkedIn hochladen",
    "上传简历并提交",
  ])
    assert.equal(takesFile(name), false, name);
});

void test("a button whose name says one more thing is the person's, in any mix of languages", () => {
  const pressed = [
    // English
    "Upload CV and Easy Apply",
    "Upload CV and continue",
    "Upload CV, Apply",
    "Upload CV - Apply now",
    "Attach resume: Send",
    "Upload CV and finish",
    "Confirm and upload CV",
    "Agree and upload CV",
    "Pay and upload CV",
    "Next and upload CV",
    "Upload resume to autofill",
    "Upload with Google",
    "Sign in to upload your CV",
    "Browse jobs",
    // Arabic
    "تأكيد ورفع السيرة الذاتية",
    "إنهاء وإرفاق السيرة الذاتية",
    "ارفع سيرتك، تقديم",
    "ارفع السيرة وتابع",
    "سجل الدخول لرفع سيرتك",
    "تصفح الوظائف",
    // Other languages, and two of them in one name
    "Aplicar y subir CV",
    "応募して履歴書をアップロード",
    "申请并上传简历",
    "Anmelden und Upload CV",
    "Bestätigen und Upload CV",
    "Dateien hochladen and confirm",
    "Lebenslauf hochladen und Profil anlegen",
    "آپلود با اپل",
    "Załącz z LinkedIn",
    // A word for a file inside another word
    "profileを選択",
    "选择 profile",
    "添加 profile",
    "เลือก profile",
    // An ending that makes another word
    "Upload documentAndSubmit",
    "Upload photoID",
    "Upload failing",
    "Anexar cartão",
  ].filter(onlyTakesFile);
  assert.deepEqual(pressed, []);
});

void test("the words people write around it leave it a button that takes a file", () => {
  const left = [
    "Browse for files",
    "Browse for a file",
    "Click to browse",
    "Upload your CV (PDF, DOCX, max 5MB)",
    "Drag and drop your cover letter here or browse",
    "Upload another document",
    "Attach supporting documents (optional)",
    "ارفع سيرتك الذاتية هنا",
    "إرفاق ملف من جهازك",
    "اختر ملفًا",
    "رفع خطاب التغطية",
    "Upload je CV",
    "Datei vom Computer auswählen",
    "Neue Datei hochladen",
    "Laden Sie hier Ihren Lebenslauf hoch",
    "Télécharger mon CV depuis mon ordinateur",
    "Subir mi CV desde el ordenador",
    "Seleccionar un archivo",
    "Selecionar arquivo do computador",
    "Carica il tuo CV",
    "Загрузить файл с компьютера",
    "点击上传简历",
    "ファイルを選択してください",
    "파일을 선택하세요",
    "Bilgisayardan dosya seçin",
    "Tải lên CV của bạn",
    "انتخاب فایل از کامپیوتر",
    "Unggah CV Anda di sini",
    "Tölts fel dokumentumokat",
    "Lataa ansioluettelosi",
    "Dokumente hochladen",
    "Wybierz pliki",
    "Dosyaları yükle",
  ].filter((name) => !onlyTakesFile(name));
  assert.deepEqual(left, []);
});
