// The words by which the stand-in agent reads a form in a language other than English and Arabic.
// A real agent knows them by itself. Each list holds the words the pages of the score use, so a
// miss there shows a fault of ApplyCalm's and not of this script.

/**
 * A pattern of any of `words`: a short Latin one as a whole word, a longer one as a start, or whole
 * with a $ after it. One in Arabic letters is whole, as Persian words are parts of Arabic ones.
 */
const anyOf = (words: string): RegExp =>
  new RegExp(
    words
      .split(",")
      .map((word) => word.trim())
      .map((word) => {
        if (/^\p{Script=Arabic}/u.test(word)) return `(?<!\\p{L})${word}(?!\\p{L})`;
        if (!/^\p{Script=Latin}/u.test(word)) return word;
        const start = `(?<!\\p{L})${word.replace("$", "")}`;
        return word.length > 4 && !word.endsWith("$") ? start : `${start}(?!\\p{L})`;
      })
      .join("|"),
    "iu",
  );

/** Words that end a form or go on to its next step. */
export const SENDS_ABROAD = anyOf(
  "enviar, envoyer, abschicken, absenden, senden, invia, wyślij, aplikuj, gönder, devam et, gửi, kirim, verstuur, verzenden, solliciteer, отправить, надіслати, відправити, 送信, 確認, 제출, 지원하기, 提交, 发送, ส่ง, שלח, שליחה, לשלב הבא, ارسال, ثبت, ذخیره",
);

/** Words at the start of a button that goes on to the next step, and never sends. */
export const NEXT_ABROAD =
  /^\P{L}*(devam( et)?|weiter|suivant|siguiente|próximo|avanti|dalej|tiếp( tục| theo)?|lanjut|selanjutnya|volgende|далее|далі|次へ|다음|下一步|ถัดไป|לשלב הבא|הבא|بعدی|مرحله بعد)(?!\p{L})/iu;

/** A page that says it requires every field, and not only those with a star. */
export const ALL_ABROAD =
  /todos los campos[^.*]*obligatorios|todos os campos[^.*]*obrigatórios|tous les champs[^.*]*obligatoires|alle felder[^.*]*pflicht|tutti i campi[^.*]*obbligatori|все поля[^.*]*обязательн|усі поля[^.*]*обов|所有[^。*]*必填/iu;

/** What such a line says when it means the fields with a star alone, or not all of them. */
export const SOME_ABROAD =
  /зв[её]здоч|зірочк|sternchen|asteris|astérisque|\b(no todos|nem todos|non tutti|pas tous|nicht alle)\b/iu;

/** A note that says what a star stands for, which marks no field. */
export const STAR_NOTE_ABROAD = /(?:campos|champs|felder|campi|поля)[^.]*\*[^.]*\p{L}/iu;

export const OPTIONAL_ABROAD =
  /optionnel|(?:non|pas) obligatoire|niet verplicht|không bắt buộc|ไม่จำเป็น|[iİ]steğe bağlı|facultati|opcional|facoltativ|opsional|tùy chọn|nieobowiązkow|optioneel|необязательн|не обязательн|необов|任意|선택사항|\(선택\)|选填|可选|ถ้ามี|לא חובה|اختیاری/iu;

export const REQUIRED_ABROAD =
  /pflichtfeld|obligatoire|obligatori[oa]|obrigatóri|\(richiesto\)|zorunlu|wajib|bắt buộc|wymagane|verplicht|обязательн|обов.?язков|必須|필수|必填|จำเป็น|חובה|الزامی|ضروری/iu;

/** The CV, by the names the forms call it and the papers that hold it. */
export const CV_ABROAD = anyOf(
  "lebenslauf, bewerbungsdokumente, bewerbungsunterlagen, curriculum, currículo, özgeçmiş, życiorys, zyciorys, резюме, 履歴書, 이력서, 简历, เรซูเม่, קורות חיים, رزومه",
);

/** A letter beside the CV, which has a field of its own. */
export const LETTER = anyOf(
  "cover letter, covering letter, motivation letter, anschreiben, motivationsschreiben, lettre, carta, lettera, list motywacyjny, motivatiebrief, ön yazı, сопроводительное, супровідний, خطاب",
);

/** A button that takes a file. */
export const TAKES_ABROAD =
  /hochladen|télécharger|joindre|sélectionnez|scegli|carica|adjuntar|anexar|yükle|unggah|tải lên|wybierz|załącz|загрузить|прикрепить|завантажити|انتخاب فایل|파일|ファイル|上传|แนบ|העלא/iu;

/** The first words of a line of a list that says to choose. */
export const CHOOSE_ABROAD =
  /^\P{L}*(?:seleccion|elija|elige|escoge|selecion|escolha|sélectionn|choisi|(?:bitte )?(?:aus)?wähl|bitte|scegli|selezion|seçin|chọn|pilih|wybierz|kies|selecteer|выберите|оберіть|виберіть|選択|선택|请选择|選擇|เลือก|בחר|انتخاب)/iu;

/** "Yes" as the whole of an answer. */
export const YES_ABROAD =
  /^(?:sí|si|sì|sim|oui|ja|evet|tak|da|có|ya|да|так|はい|예|네|是|有|ใช่|כן|بله)$/iu;

type Told = readonly [asks: RegExp, answer: string];

/** What the made-up person answers, by the words of a question. The narrower ones come first. */
export const TOLD_ABROAD: readonly Told[] = [
  [
    anyOf(
      "correo, courriel, e-posta, eposta, adresse mail, mail, почт, メール, xxx@xxx, 이메일, 邮箱, 邮件, อีเมล, דואר אלקטרוני, אימייל, ایمیل",
    ),
    "rana.haddad@example.com",
  ],
  [
    anyOf(
      "teléfono, telefon, téléphone, telefone, telefono, celular, móvil, handy, cep tel, gsm, whatsapp, điện thoại, nomor hp, telefoon, телефон, 電話, 000-000-0000, 연락처, 휴대폰, 전화, 电话, 手机, 联系方式, เบอร์, โทรศัพท์, טלפון, تلفن, موبایل, شماره تماس, 0812",
    ),
    "0851234567",
  ],
  [
    anyOf(
      "salari, pretensi, gehalt, salaire, maaş, ücret, mức lương, gaji, wynagrodz, oczekiwania finans, stipendio, rp, зарплат, 給与, 年収, 연봉, 薪, เงินเดือน, שכר, حقوق",
    ),
    "4000",
  ],
  [anyOf("line id"), "rana-haddad"],
  [anyOf("زبان"), "English"],
  [anyOf("نسبت"), "Friend"],
  [/^\P{L}*معدل\P{L}*$|مدت دوره/u, "18"],
  [anyOf("عنوان دوره"), "First aid"],
  [/\(سال\)/, "2026"],
  [
    anyOf(
      "alter$, edad, âge, idade, yaş, yaşınız, wiek, usia, возраст, 年齢, 나이, 年龄, อายุ, גיל, повних років",
    ),
    "31",
  ],
  [
    anyOf(
      "frühester, eintritt, fecha, date, data, tarih, tanggal, ngày, дата, 希望日, 날짜, 日期, วันที่, תאריך, تاریخ",
    ),
    "2026-06-01",
  ],
  [
    anyOf(
      "postleitzahl, plz, code postal, código postal, cap, posta kodu, индекс, індекс, 郵便番号, 0000, 000, 우편번호, 邮编, מיקוד",
    ),
    "02152",
  ],
  [anyOf("hausnummer, numer domu, буд. №, кв. №, מספר בית"), "12"],
  [
    anyOf(
      "straße, strasse, dirección, domicilio, adresse, endereço, indirizzo, adres, địa chỉ, alamat, jalan, улица, вулиця, буд, адрес, проживания, 番地, 町(?!村), 주소, 地址, ที่อยู่, רחוב, כתובת, آدرس, نشانی",
    ),
    "12 Garden Row",
  ],
  [
    anyOf(
      "wohnort, ort, ciudad, localidad, ville, cidade, comune, miasto, miejscowość, şehir, ilçe, thành phố, kota, kabupaten, woonplaats, plaats, город, місто, 市区町村, 市, 城市, จังหวัด, יישוב, עיר, شهر محل, محل صدور, محل تولد, населений пункт",
    ),
    "Dublin",
  ],
  [
    anyOf("provinc, estado, bundesland, województwo, il, tỉnh, область, 都道府県, 省, استان"),
    "Leinster",
  ],
  [anyOf("країна, страна, ülke, país, paese, 国(?!籍), 국가, کشور, מדינה"), "Ireland"],
  [
    anyOf(
      "nationalität, nacionalidad, nationalité, nacionalidade, nazionalità, uyruk, quốc tịch, гражданство, 国籍, 국적, אזרחות, ملیت",
    ),
    "Irish",
  ],
  [
    anyOf(
      "universi, institusi, schule, escuela, école, okul, trường, uczelni, вуз, 学校, 학교, สถาบัน, מוסד, دانشگاه, موسسه برگزار",
    ),
    "Trinity College Dublin",
  ],
  [
    anyOf(
      "titolo di studi, estudios, abschluss, formation, escolaridade, eğitim, trình độ, pendidikan, jurusan, wykształcenie, образование, 学歴, 학력, 学历, 专业, ระดับการศึกษา, השכלה, تحصیلات, مدرک, رشته",
    ),
    "Computer science",
  ],
  [
    anyOf(
      "asunto, puesto, vacante, cargo, stelle, poste, stanowisko, pozisyon, vị trí, posisi, functie, должность, вакансия, посада, 職種, 希望職, 지원분야, 직무, 职位, 岗位, ตำแหน่ง, משרה, شغل, شغلی, سمت",
    ),
    "Support engineer",
  ],
  [
    anyOf(
      "empresa, firma, entreprise, azienda, şirket, công ty, perusahaan, компания, 会社, 회사, 公司, บริษัท, חברה, شرکت",
    ),
    "Orchard Lane",
  ],
  [
    anyOf(
      "نام و نام خانوادگی, imię i nazwisko, nombre y apellido, nome e cognome, nome e sobrenome, nom et prénom, voornaam en achternaam, фамилия имя, имя и фамилия, ad soyad, vor- und nachname",
    ),
    "Rana Haddad",
  ],
  [anyOf("セイ, 姓.*カナ"), "ハダド"],
  [anyOf("メイ, フリガナ, ふりがな, カナ"), "ラナ"],
  [
    anyOf(
      "apellido, nom, nachname, familienname, sobrenome, cognome, soyad, nazwisko, achternaam, фамилия, прізвище, 姓, 성(?!명), นามสกุล, שם משפחה, نام خانوادگی",
    ),
    "Haddad",
  ],
  [anyOf("prénom, voornaam, imię"), "Rana"],
  [
    anyOf(
      "nombre, nome, adınız, họ và tên, họ tên, nama, naam, ad, имя, фио, піб, ім, iм, по батькові, 氏名, 名, 이름, 성명, ชื่อ, שם, نام",
    ),
    "Rana Haddad",
  ],
];
