// The words by which a button or a link says that it takes a file of this computer, in each language
// that has a table (languages/), written as a phrase there is. English and Arabic are in files.ts.
// A name proves nothing: the guard judges the file field itself, and holds what a press makes the
// page send (ARCHITECTURE §4.4).

interface TakesWords {
  /** The language's name in English, as its table has it. */
  readonly language: string;
  /** Words that ask for a file by themselves, as "upload" does. */
  readonly takes: string;
  /** Words that may ask for anything, or load more of a page, and count beside a word for a file. */
  readonly picks: string;
  /** Words for a file of the page's own, where one word is both "upload" and "download". */
  readonly own?: string;
}

export const TAKES_WORDS: readonly TakesWords[] = [
  {
    language: "Azerbaijani",
    takes: "=yüklə, =yükləyin, qoşun",
    picks: "yüklə, yükləyin, seç, seçin, əlavə et, əlavə edin",
  },
  {
    language: "Bengali",
    takes: "আপলোড, সংযুক্ত করুন",
    picks: "নির্বাচন করুন, বেছে নিন, যোগ করুন",
  },
  {
    language: "Bulgarian",
    takes: "качи, качете, качване, прикачи, прикачете, прикачване",
    picks: "избери, изберете, избор, добави, добавете",
  },
  {
    language: "Chinese",
    takes: "上传, 上傳",
    picks: "选择, 選擇, 选取, 選取, 添加, 新增",
  },
  {
    language: "Croatian",
    takes: "priloži, priložite, prenesi, prenesite, =učitaj",
    picks: "učitaj, učitajte, učitavanje, odaberi, odaberite, izaberi, izaberite, dodaj, dodajte",
  },
  {
    language: "Czech",
    takes: "nahrát, nahrajte, nahrání, přiložit, přiložte",
    picks: "připojit, připojte, vybrat, vyberte, přidat, přidejte, zvolte",
  },
  {
    language: "Danish",
    takes: "vedhæft, vedhæfte, uploade",
    picks: "vælg, vælge, tilføj, tilføje",
  },
  {
    language: "Dutch",
    takes: "uploaden, bijvoegen, =bladeren",
    picks: "kies, kiezen, selecteer, selecteren, toevoegen, voeg, bladeren",
  },
  {
    language: "Estonian",
    takes: "laadi üles, laadige üles, üleslaadimine, manusta",
    picks: "üles, vali, valige, lisa, lisage",
  },
  {
    language: "Finnish",
    takes: "=selaa, =liitä",
    picks: "lataa, lataaminen, valitse, lisää, liitä, selaa",
  },
  {
    language: "French",
    takes: "téléverser, téléversez, =joindre, =parcourir, =télécharger, =importer",
    picks:
      "télécharger, téléchargez, importer, importez, joindre, joignez, choisir, choisissez, sélectionner, sélectionnez, ajouter, ajoutez, déposer, déposez, glissez, charger, chargez, parcourir",
    own: "modèle, modèles, formulaire, offre, fiche, description, brochure, notice, annonce",
  },
  {
    language: "German",
    takes:
      "hochladen, hochzuladen, uploaden, anhängen, anhaengen, beifügen, beifuegen, =durchsuchen",
    picks:
      "hoch, auswählen, auswaehlen, wählen, waehlen, hinzufügen, hinzufuegen, ablegen, durchsuchen",
  },
  {
    language: "Greek",
    takes: "ανέβασμα, ανεβάστε, ανέβασε, επισύναψη, επισυνάψτε, =μεταφόρτωση",
    picks: "μεταφόρτωση, μεταφορτώστε, επιλογή, επιλέξτε, προσθήκη, προσθέστε",
  },
  {
    language: "Hebrew",
    takes: "העלה, העלאה, העלאת, העלו, צרף, צרפו, צירוף",
    picks: "בחר, בחרו, בחירת, הוסף, הוסיפו, הוספת",
  },
  {
    language: "Hindi",
    takes: "अपलोड, संलग्न करें",
    picks: "चुनें, चयन करें, जोड़ें",
  },
  {
    language: "Hungarian",
    takes: "feltöltés, feltöltése, feltöltöm, töltse fel, csatolás, csatolása, csatolja, =tallózás",
    picks:
      "fel, tallózás, tallózása, kiválasztás, kiválasztása, válasszon, válassz, hozzáadás, hozzáadása",
  },
  {
    language: "Indonesian",
    takes: "unggah, mengunggah, lampirkan",
    picks: "pilih, tambah, tambahkan",
  },
  {
    language: "Italian",
    takes: "allega, allegare, =carica, =sfoglia",
    picks:
      "carica, caricare, caricamento, scegli, seleziona, selezionare, aggiungi, trascina, sfoglia",
  },
  {
    language: "Japanese",
    takes: "アップロード, 添付, =参照",
    picks: "参照, 選択, 追加, 選ぶ",
  },
  {
    language: "Korean",
    takes: "업로드, 첨부",
    picks: "선택, 추가, 찾기, 올리기",
  },
  {
    language: "Latvian",
    takes: "augšupielādēt, augšupielādējiet, augšupielāde",
    picks: "izvēlēties, izvēlieties, pievienot, pievienojiet",
  },
  {
    language: "Lithuanian",
    takes: "įkelti, įkelkite, prisegti, prisekite",
    picks: "pasirinkti, pasirinkite, pridėti, pridėkite",
  },
  {
    language: "Malay",
    takes: "muat naik, lampirkan",
    picks: "pilih, tambah",
  },
  {
    language: "Norwegian",
    takes: "last opp, laste opp, legg ved, legge ved",
    picks: "velg, legg til",
  },
  {
    language: "Persian",
    takes: "آپلود, =بارگذاری",
    picks: "بارگذاری, انتخاب, افزودن",
  },
  {
    language: "Polish",
    takes: "wgraj, wgrać, załącz, załączyć, =przeglądaj",
    picks: "przeglądaj, dołącz, wybierz, wybrać, dodaj, dodać",
  },
  {
    language: "Portuguese",
    takes: "anexar, anexe, =carregar, =procurar",
    picks:
      "carregar, carregue, escolher, escolha, selecionar, selecione, adicionar, adicione, arraste, procurar",
  },
  {
    language: "Romanian",
    takes: "atașează, atașați, atașare, =încarcă, =încărcați",
    picks:
      "încarcă, încărcați, încărcare, încărcarea, alege, alegeți, selectează, selectați, adaugă, adăugați",
  },
  {
    language: "Russian",
    takes: "прикрепить, прикрепите, приложить, приложите, =загрузить, =обзор",
    picks: "загрузить, загрузите, загрузка, выбрать, выберите, добавить, добавьте, перетащите",
  },
  {
    language: "Serbian",
    takes: "отпреми, отпремите, otpremi, otpremite, приложи, приложите, priloži, priložite",
    picks: "учитај, učitaj, изабери, изаберите, izaberi, izaberite, одабери, odaberi, додај, dodaj",
  },
  {
    language: "Slovak",
    takes: "nahrať, nahrajte, nahranie, priložiť, priložte",
    picks: "vybrať, vyberte, pridať, pridajte",
  },
  {
    language: "Spanish",
    takes: "adjuntar, adjunte, adjunta, anexar, =subir, =cargar, =examinar",
    picks:
      "subir, sube, suba, cargar, cargue, seleccionar, seleccione, selecciona, elegir, elija, elige, agregar, agregue, añadir, añade, arrastre, arrastra, examinar",
  },
  {
    language: "Swedish",
    takes: "ladda upp, uppladdning, bifoga, =bläddra",
    picks: "välj, välja, lägg till, bläddra",
  },
  {
    language: "Thai",
    takes: "อัปโหลด, อัพโหลด, แนบ",
    picks: "เลือก, เพิ่ม",
  },
  {
    language: "Turkish",
    takes: "=yükle, =gözat",
    picks: "yükle, yükleyin, yükleme, seç, seçin, seçiniz, ekle, ekleyin, gözat",
  },
  {
    language: "Ukrainian",
    takes: "прикріпити, прикріпіть, =завантажити",
    picks:
      "завантажити, завантажте, завантаження, вибрати, виберіть, обрати, оберіть, додати, додайте",
  },
  {
    language: "Urdu",
    takes: "اپ لوڈ, اپلوڈ, منسلک کریں",
    picks: "منتخب کریں, شامل کریں",
  },
  {
    language: "Vietnamese",
    takes: "tải lên, đính kèm",
    picks: "lên, chọn, thêm",
    own: "mẫu",
  },
];
