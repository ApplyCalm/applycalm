// The words by which a button or a link says that it takes a file of this computer, in each language
// that has a table (languages/), written as a phrase there is. English and Arabic are in files.ts.
// A name proves nothing: the guard judges the file field itself, and holds what a press makes the
// page send (ARCHITECTURE §4.4). A name with a word of no list here is the person's.

interface TakesWords {
  /** The language's name in English, as its table has it. */
  readonly language: string;
  /** Words that ask for a file by themselves, as "upload" does. */
  readonly takes: string;
  /** Words that may ask for anything, or load more of a page, and count beside a word for a file. */
  readonly picks: string;
  /**
   * Other words such a name may hold: each form of the table's words for a file, and words such as
   * "here", "from your computer" and "drag".
   */
  readonly around?: string;
}

export const TAKES_WORDS: readonly TakesWords[] = [
  {
    language: "Azerbaijani",
    takes: "=yüklə, =yükləyin, qoşun",
    picks: "yüklə, yükləyin, seç, seçin, əlavə et, əlavə edin",
    around:
      "faylı, faylları, fayllar, sənədi, sənədləri, sənədlər, fotonu, özgeçmişi, məktubu, və ya, buraya, bura, kompüterdən, cihazdan, yeni, sürükləyin",
  },
  {
    language: "Bengali",
    takes: "আপলোড, সংযুক্ত করুন",
    picks: "নির্বাচন করুন, বেছে নিন, যোগ করুন",
    around: "এখানে, অথবা, বা, কম্পিউটার থেকে, নতুন, একটি, আপনার, করুন",
  },
  {
    language: "Bulgarian",
    takes: "качи, качете, качване, прикачи, прикачете, прикачване",
    picks: "избери, изберете, избор, добави, добавете",
    around:
      "файла, файлове, файловете, документа, документи, документите, или, тук, от, компютър, компютъра, устройство, нов, мотивационно, с, вашия, си, ви",
  },
  {
    language: "Chinese",
    takes: "上传, 上傳",
    picks: "选择, 選擇, 选取, 選取, 添加, 新增",
    around: "或, 拖放, 拖拽, 到此处, 到此處, 从电脑, 從電腦, 本地, 点击, 點擊, 您的, 我的, 个, 新",
  },
  {
    language: "Croatian",
    takes: "priloži, priložite, prenesi, prenesite, =učitaj",
    picks: "učitaj, učitajte, učitavanje, odaberi, odaberite, izaberi, izaberite, dodaj, dodajte",
    around:
      "datoteku, datoteke, datoteka, dokumente, dokumenti, prilog, priloge, fotografiju, fotografije, sliku, slike, životopisa, ili, ovdje, s, sa, računala, uređaja, novi, novu, motivacijsko, svoj, povuci, povucite",
  },
  {
    language: "Czech",
    takes: "nahrát, nahrajte, nahrání, přiložit, přiložte",
    picks: "připojit, připojte, vybrat, vyberte, přidat, přidejte, zvolte",
    around:
      "soubory, soubor, souboru, dokumenty, přílohu, přílohy, příloha, fotografii, fotografie, fotku, životopisu, nebo, sem, zde, z, ze, počítače, zařízení, nový, svůj, motivační, přetáhněte",
  },
  {
    language: "Danish",
    takes: "vedhæft, vedhæfte, uploade",
    picks: "vælg, vælge, tilføj, tilføje",
    around:
      "filen, dokumenter, dokumentet, bilaget, billede, billeder, billedet, eller, her, fra, computer, din, ny, en, et, op, træk",
  },
  {
    language: "Dutch",
    takes: "uploaden, bijvoegen, =bladeren",
    picks: "kies, kiezen, selecteer, selecteren, toevoegen, voeg, bladeren",
    around:
      "bestanden, documenten, bijlage, bijlagen, foto's, afbeelding, afbeeldingen, of, hier, vanaf, computer, apparaat, nieuw, nieuwe, mijn, sleep, je, jouw, op, uit",
  },
  {
    language: "Estonian",
    takes: "laadi üles, laadige üles, üleslaadimine, manusta",
    picks: "üles, vali, valige, lisa, lisage",
    around:
      "dokument, dokumendi, dokumendid, fotod, elulookirjelduse, motivatsioonikirja, või, siia, siit, arvutist, seadmest, uus, laadi, laadige, lohista",
  },
  {
    language: "Finnish",
    takes: "=selaa, =liitä",
    picks: "lataa, lataaminen, valitse, lisää, liitä, selaa",
    around:
      "tiedoston, tiedostot, tiedostoja, asiakirjan, asiakirjat, liitteen, valokuvan, ansioluettelosi, ansioluettelon, hakemuskirje, tai, tähän, tästä, tietokoneelta, laitteelta, uusi, oma, vedä",
  },
  {
    language: "French",
    takes: "téléverser, téléversez, =joindre, =parcourir, =télécharger, =importer",
    picks:
      "télécharger, téléchargez, importer, importez, joindre, joignez, choisir, choisissez, sélectionner, sélectionnez, ajouter, ajoutez, déposer, déposez, glissez, charger, chargez, parcourir",
    around:
      "fichiers, documents, photos, images, lettre, lettres, ici, ou, mon, ma, mes, un, une, depuis, ordinateur, appareil, nouveau, nouvelle, de motivation, votre, glisser, curriculum, vitae",
  },
  {
    language: "German",
    takes:
      "hochladen, hochzuladen, uploaden, anhängen, anhaengen, beifügen, beifuegen, =durchsuchen",
    picks:
      "hoch, auswählen, auswaehlen, wählen, waehlen, hinzufügen, hinzufuegen, ablegen, durchsuchen",
    around:
      "dateien, dokumente, dokumenten, fotos, bilder, lebenslaufs, zeugnisse, oder, hier, vom, von, computer, gerät, rechner, meinen, meine, mein, neue, neuen, neues, einen, eine, laden, lade, ziehen, hierher, bewerbungsunterlagen, unterlagen, bewerbungsdokumente, motivationsschreiben",
  },
  {
    language: "Greek",
    takes: "ανέβασμα, ανεβάστε, ανέβασε, επισύναψη, επισυνάψτε, =μεταφόρτωση",
    picks: "μεταφόρτωση, μεταφορτώστε, επιλογή, επιλέξτε, προσθήκη, προσθέστε",
    around:
      "φωτογραφία, φωτογραφίας, φωτογραφίες, βιογραφικό, βιογραφικού, βιογραφικών, επιστολή, επιστολής, ή, εδώ, από, υπολογιστή, συσκευή, νέο, νέου, αρχείων, βιογραφικού, σημειώματος, αρχεία, έγγραφο, έγγραφα, συνημμένο",
  },
  {
    language: "Hebrew",
    takes: "העלה, העלאה, העלאת, העלו, צרף, צרפו, צירוף",
    picks: "בחר, בחרו, בחירת, הוסף, הוסיפו, הוספת",
    around: "או, כאן, מהמחשב, מחשב, חדש, חדשה, שלי, גרור, גררו, הקובץ, הקבצים, המסמך, מקדים",
  },
  {
    language: "Hindi",
    takes: "अपलोड, संलग्न करें",
    picks: "चुनें, चयन करें, जोड़ें",
    around: "यहाँ, यहां, या, कंप्यूटर से, नया, नई, एक, अपलोड, करना",
  },
  {
    language: "Hungarian",
    takes: "feltöltés, feltöltése, feltöltöm, töltse fel, csatolás, csatolása, csatolja, =tallózás",
    picks:
      "fel, tallózás, tallózása, kiválasztás, kiválasztása, válasszon, válassz, hozzáadás, hozzáadása",
    around:
      "fájlt, fájlok, fájlokat, dokumentumot, dokumentumok, dokumentumokat, melléklet, mellékletet, mellékletek, fényképet, önéletrajzot, önéletrajzom, önéletrajzát, levelet, vagy, ide, itt, számítógépről, eszközről, új, töltse, töltsd, tölts, válassza, ki, húzza, motivációs",
  },
  {
    language: "Indonesian",
    takes: "unggah, mengunggah, lampirkan",
    picks: "pilih, tambah, tambahkan",
    around:
      "surat, foto, atau, di sini, dari, komputer, perangkat, baru, saya, seret, lamaran kerja",
  },
  {
    language: "Italian",
    takes: "allega, allegare, =carica, =sfoglia",
    picks:
      "carica, caricare, caricamento, scegli, seleziona, selezionare, aggiungi, trascina, sfoglia",
    around:
      "foto, curriculum, lettera, lettere, o, qui, dal, dalla, computer, dispositivo, nuovo, nuova, mio, un, una, i, tuoi, vitae, di presentazione, presentazione, motivazionale, trascinare",
  },
  {
    language: "Japanese",
    takes: "アップロード, 添付, =参照",
    picks: "参照, 選択, 追加, 選ぶ",
    around:
      "または, ここに, ここから, パソコンから, 端末から, 新しい, して, する, してください, から, を, の, に, ドラッグ, ドロップ, 添付, クリック",
  },
  {
    language: "Korean",
    takes: "업로드, 첨부",
    picks: "선택, 추가, 찾기, 올리기",
    around:
      "또는, 여기에, 여기, 컴퓨터에서, 내, 기기에서, 새, 하기, 하세요, 해주세요, 을, 를, 드래그, 해서",
  },
  {
    language: "Latvian",
    takes: "augšupielādēt, augšupielādējiet, augšupielāde",
    picks: "izvēlēties, izvēlieties, pievienot, pievienojiet",
    around:
      "failu, failus, faili, dokumentu, dokumentus, pielikumu, pielikumus, attēlu, attēlus, fotoattēlu, vēstuli, vai, šeit, no, datora, ierīces, jaunu, savu, motivācijas",
  },
  {
    language: "Lithuanian",
    takes: "įkelti, įkelkite, prisegti, prisekite",
    picks: "pasirinkti, pasirinkite, pridėti, pridėkite",
    around:
      "failą, failus, dokumentą, dokumentus, priedą, priedus, nuotrauką, nuotraukas, paveikslėlį, gyvenimo aprašymą, laišką, arba, čia, iš, kompiuterio, įrenginio, naują, savo, motyvacinį",
  },
  {
    language: "Malay",
    takes: "muat naik, lampirkan",
    picks: "pilih, tambah",
    around: "surat, atau, di sini, dari, daripada, komputer, peranti, baharu, saya, seret, fail",
  },
  {
    language: "Norwegian",
    takes: "last opp, laste opp, legg ved, legge ved",
    picks: "velg, legg til",
    around:
      "filen, dokumenter, dokumentet, vedlegget, bilde, bilder, bildet, eller, her, fra, datamaskin, datamaskinen, enhet, ny, nytt, en, et, opp, dra",
  },
  {
    language: "Persian",
    takes: "آپلود, =بارگذاری, انتخاب فایلها, بارگذاری فایلها",
    picks: "بارگذاری, انتخاب, افزودن",
    around: "یا, اینجا, از, کامپیوتر, رایانه, دستگاه, جدید, کردن, کنید, نمایید, یک, های, ها",
  },
  {
    language: "Polish",
    takes: "wgraj, wgrać, załącz, załączyć, =przeglądaj",
    picks: "przeglądaj, dołącz, wybierz, wybrać, dodaj, dodać",
    around:
      "plików, pliku, dokumenty, dokumentu, załącznik, załączniki, życiorys, lub, tutaj, tu, z, ze, komputera, urządzenia, nowy, nowe, swoje, mój, moje, motywacyjny, przeciągnij",
  },
  {
    language: "Portuguese",
    takes: "anexar, anexe, =carregar, =procurar",
    picks:
      "carregar, carregue, escolher, escolha, selecionar, selecione, adicionar, adicione, arraste, procurar",
    around:
      "arquivos, ficheiros, documentos, anexos, fotos, currículos, cartas, ou, aqui, do computador, do dispositivo, novo, nova, meu, um, uma, os, seus, de apresentação, vitae, solte, arrastar",
  },
  {
    language: "Romanian",
    takes: "atașează, atașați, atașare, =încarcă, =încărcați",
    picks:
      "încarcă, încărcați, încărcare, încărcarea, alege, alegeți, selectează, selectați, adaugă, adăugați",
    around:
      "fișiere, fișierul, fișierele, documentul, documente, documentele, atașamente, scrisoare, scrisoarea, fotografie, sau, aici, din, calculator, dispozitiv, nou, nouă, un, o, de intenție, tau, dvs",
  },
  {
    language: "Russian",
    takes: "прикрепить, прикрепите, приложить, приложите, =загрузить, =обзор",
    picks: "загрузить, загрузите, загрузка, выбрать, выберите, добавить, добавьте, перетащите",
    around:
      "файлы, файлов, файла, документы, документов, фотографию, фотографии, или, сюда, здесь, с, со, из, компьютера, устройства, новый, новое, своё, свое, свой, мой, сопроводительное",
  },
  {
    language: "Serbian",
    takes: "отпреми, отпремите, otpremi, otpremite, приложи, приложите, priloži, priložite",
    picks: "учитај, učitaj, изабери, изаберите, izaberi, izaberite, одабери, odaberi, додај, dodaj",
    around:
      "датотеку, датотеке, фајлове, документа, документе, фотографију, слику, слике, биографију, datoteku, datoteke, fajlove, dokumenta, dokumente, fotografiju, sliku, slike, biografiju, прилог, prilog, или, овде, са, рачунара, уређаја, нови, свој, ili, ovde, sa, računara, uređaja, novi, svoj",
  },
  {
    language: "Slovak",
    takes: "nahrať, nahrajte, nahranie, priložiť, priložte",
    picks: "vybrať, vyberte, pridať, pridajte",
    around:
      "súbory, súboru, dokumenty, prílohu, prílohy, príloha, fotografiu, fotografie, fotku, životopisu, alebo, sem, tu, z, zo, počítača, zariadenia, nový, svoj, motivačný",
  },
  {
    language: "Spanish",
    takes: "adjuntar, adjunte, adjunta, anexar, =subir, =cargar, =examinar",
    picks:
      "subir, sube, suba, cargar, cargue, seleccionar, seleccione, selecciona, elegir, elija, elige, agregar, agregue, añadir, añade, arrastre, arrastra, examinar",
    around:
      "archivos, ficheros, documentos, fotos, imagen, imágenes, cartas, currículums, o, aquí, desde, ordenador, computadora, dispositivo, nuevo, nueva, mi, un, una, tus, sus, de presentación, suelta, suelte, vitae",
  },
  {
    language: "Swedish",
    takes: "ladda upp, uppladdning, bifoga, =bläddra",
    picks: "välj, välja, lägg till, bläddra",
    around:
      "filen, dokumentet, bilaga, bilagan, foton, bilder, bilden, eller, här, från, dator, datorn, enhet, enheten, ny, nytt, en, ett, upp, personligt, dra",
  },
  {
    language: "Thai",
    takes: "อัปโหลด, อัพโหลด, แนบ",
    picks: "เลือก, เพิ่ม",
    around: "หรือ, ที่นี่, จากคอมพิวเตอร์, จากอุปกรณ์, ใหม่, ลาก, วาง, คลิกเพื่อ",
  },
  {
    language: "Turkish",
    takes: "=yükle, =gözat",
    picks: "yükle, yükleyin, yükleme, seç, seçin, seçiniz, ekle, ekleyin, gözat",
    around:
      "dosyası, dosyaları, dosyalar, dosyayı, dosyanızı, belgesi, belgeler, belgeleri, belgeyi, fotoğrafı, resmi, görseli, özgeçmişi, özgeçmişinizi, özgeçmişimi, mektubu, veya, ya da, buraya, burada, bilgisayardan, cihazdan, yeni, ön yazı, sürükleyin",
  },
  {
    language: "Ukrainian",
    takes: "прикріпити, прикріпіть, =завантажити",
    picks:
      "завантажити, завантажте, завантаження, вибрати, виберіть, обрати, оберіть, додати, додайте",
    around:
      "файли, файлів, файлу, документи, документів, фотографію, фотографії, або, сюди, тут, з, із, комп'ютера, пристрою, новий, нове, своє, свій, моє, мій, супровідний",
  },
  {
    language: "Urdu",
    takes: "اپ لوڈ, اپلوڈ, منسلک کریں",
    picks: "منتخب کریں, شامل کریں",
    around: "دستاویزات, دستاویزیں, یا, یہاں, کمپیوٹر سے, نیا, نئی, ایک, لوڈ",
  },
  {
    language: "Vietnamese",
    takes: "tải lên, đính kèm",
    picks: "lên, chọn, thêm",
    around:
      "hoặc, tại đây, ở đây, vào đây, từ, máy tính, thiết bị, mới, tải, một, kéo, thả, tập tin, xin việc, hồ sơ",
  },
];
