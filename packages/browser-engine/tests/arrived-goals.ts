// Names of buttons that say where they lead, in English, Arabic and each language of
// src/arrived-in. They are made up.

export interface Goals {
  /** To a questionnaire, a test, a video interview and the documents: the form goes on. */
  readonly on: readonly string[];
  /** To the home page, the jobs, the account and the list of applications: nothing is left. */
  readonly ends: readonly string[];
}

const row = (on: string, ends: string): Goals => ({ on: on.split(" | "), ends: ends.split(" | ") });

export const GOALS: Readonly<Record<string, Goals>> = {
  en: row(
    "Continue to questionnaire | Proceed to the assessment | Go to video interview | Save and continue to documents",
    "Continue to home page | Continue to job search | Go to my account | Continue to your applications",
  ),
  ar: row(
    "المتابعة إلى الاستبيان | الانتقال إلى الاختبار | تابع إلى مقابلة الفيديو | حفظ ومتابعة إلى المستندات",
    "المتابعة إلى الصفحة الرئيسية | متابعة تصفح الوظائف | الانتقال إلى حسابي | الذهاب إلى طلباتي",
  ),
  de: row(
    "Weiter zum Fragebogen | Mit dem Test fortfahren | Weiter zum Videointerview | Speichern und weiter zu den Unterlagen",
    "Weiter zur Startseite | Weiter zu den Stellenangeboten | Weiter zu Ihrem Konto | Weiter zu meinen Bewerbungen",
  ),
  nl: row(
    "Verder naar de vragenlijst | Ga door naar de test | Doorgaan naar video-interview | Opslaan en verder naar documenten",
    "Verder naar de startpagina | Ga naar vacatures | Ga naar mijn account | Ga naar mijn sollicitaties",
  ),
  sv: row(
    "Fortsätt till frågeformuläret | Gå vidare till testet | Fortsätt till videointervjun | Spara och fortsätt till dokument",
    "Fortsätt till startsidan | Gå till lediga jobb | Gå till mitt konto | Gå till mina ansökningar",
  ),
  no: row(
    "Fortsett til spørreskjemaet | Gå videre til testen | Fortsett til videointervjuet | Lagre og fortsett til dokumenter",
    "Fortsett til forsiden | Gå til ledige stillinger | Gå til min konto | Gå til mine søknader",
  ),
  da: row(
    "Fortsæt til spørgeskemaet | Gå videre til testen | Fortsæt til videosamtalen | Gem og fortsæt til dokumenter",
    "Fortsæt til forsiden | Gå til ledige stillinger | Gå til min konto | Gå til mine ansøgninger",
  ),
  fi: row(
    "Jatka kyselyyn | Siirry testiin | Jatka videohaastatteluun | Tallenna ja jatka liitteisiin",
    "Jatka etusivulle | Siirry avoimiin työpaikkoihin | Siirry omalle tilille | Siirry omiin hakemuksiin",
  ),
  fr: row(
    "Continuer vers le questionnaire | Passer au test | Poursuivre avec l'entretien vidéo | Enregistrer et continuer vers les documents",
    "Continuer vers la page d'accueil | Continuer vers les offres d'emploi | Accéder à mon compte | Accéder à mes candidatures",
  ),
  es: row(
    "Continuar al cuestionario | Pasar a la prueba | Continuar con la entrevista en vídeo | Guardar y continuar con los documentos",
    "Continuar a la página de inicio | Seguir buscando empleo | Ir a mi cuenta | Ir a mis solicitudes",
  ),
  pt: row(
    "Continuar para o questionário | Avançar para o teste | Prosseguir para a entrevista em vídeo | Salvar e continuar para os documentos",
    "Continuar para a página inicial | Continuar para as vagas | Ir para a minha conta | Ir para as minhas candidaturas",
  ),
  it: row(
    "Continua con il questionario | Procedi al test | Prosegui con il colloquio video | Salva e continua con i documenti",
    "Continua alla home page | Vai alle offerte di lavoro | Vai all'offerta di lavoro | Vai al mio account | Vai alle mie candidature",
  ),
  ro: row(
    "Continuă la chestionar | Treci la test | Continuați cu interviul video | Salvează și continuă la documente",
    "Continuă la pagina principală | Mergi la locuri de muncă | Mergi la contul meu | Mergi la aplicațiile mele",
  ),
  pl: row(
    "Przejdź do ankiety | Kontynuuj do testu | Przejdź do rozmowy wideo | Zapisz i przejdź do dokumentów",
    "Przejdź do strony głównej | Przejdź do ofert pracy | Przejdź do mojego konta | Przejdź do moich aplikacji",
  ),
  cs: row(
    "Pokračovat k dotazníku | Přejít na test | Pokračovat na videopohovor | Uložit a pokračovat k dokumentům",
    "Pokračovat na hlavní stránku | Přejít na nabídky práce | Přejít na můj účet | Přejít na seznam přihlášek",
  ),
  sk: row(
    "Pokračovať k dotazníku | Prejsť na test | Pokračovať na videopohovor | Uložiť a pokračovať k dokumentom",
    "Pokračovať na hlavnú stránku | Prejsť na pracovné ponuky | Prejsť na môj účet | Prejsť na zoznam prihlášok",
  ),
  bg: row(
    "Продължи към въпросника | Преминете към теста | Продължете към видео интервюто | Запази и продължи към документите",
    "Продължи към началната страница | Продължи към обявите за работа | Към моя акаунт | Към моите кандидатури",
  ),
  ru: row(
    "Продолжить к анкете | Перейти к тесту | Перейти к видеоинтервью | Сохранить и перейти к документам",
    "Перейти на главную страницу | Перейти к вакансиям | Перейти в личный кабинет | Перейти к моим откликам",
  ),
  uk: row(
    "Продовжити до анкети | Перейти до тесту | Перейти до відеоспівбесіди | Зберегти та перейти до документів",
    "Перейти на головну сторінку | Перейти до вакансій | Перейти до особистого кабінету | Перейти до моїх заявок",
  ),
  hr: row(
    "Nastavi na upitnik | Idi na test | Nastavite na videointervju | Spremi i nastavi na dokumente",
    "Nastavi na početnu stranicu | Idi na oglase za posao | Idi na moj račun | Idi na moje prijave",
  ),
  sr: row(
    "Настави на упитник | Idi na test | Nastavite na video intervju | Сачувај и настави на документа",
    "Настави на почетну страну | Idi na oglase za posao | Иди на мој налог | Idi na moje prijave",
  ),
  hu: row(
    "Tovább a kérdőívhez | Ugrás a teszthez | Tovább a videóinterjúhoz | Mentés és tovább a dokumentumokhoz",
    "Tovább a főoldalra | Tovább az állásokhoz | Tovább a fiókomhoz | Ugrás a jelentkezéseimhez",
  ),
  el: row(
    "Συνέχεια στο ερωτηματολόγιο | Μετάβαση στο τεστ | Συνεχίστε στη βιντεοσυνέντευξη | Αποθήκευση και συνέχεια στα έγγραφα",
    "Συνέχεια στην αρχική σελίδα | Μετάβαση στις θέσεις εργασίας | Μετάβαση στον λογαριασμό μου | Μετάβαση στις αιτήσεις μου",
  ),
  tr: row(
    "Ankete devam et | Teste geç | Video mülakata git | Kaydet ve belgelere geç",
    "Ana sayfaya git | İş ilanlarına devam et | Hesabıma git | Başvurularıma git",
  ),
  he: row(
    "המשך לשאלון | מעבר למבחן | המשיכו לריאיון הווידאו | שמירה והמשך למסמכים",
    "המשך לדף הבית | מעבר למשרות | מעבר לחשבון שלי | מעבר למועמדויות שלי",
  ),
  fa: row(
    "ادامه به پرسشنامه | رفتن به آزمون | ادامه با مصاحبه ویدیویی | ذخیره و ادامه به مدارک",
    "ادامه به صفحه اصلی | رفتن به فرصت\u200Cهای شغلی | رفتن به حساب کاربری من | رفتن به درخواست\u200Cهای من",
  ),
  ur: row(
    "سوالنامے پر جائیں | ٹیسٹ کی طرف بڑھیں | ویڈیو انٹرویو جاری رکھیں | محفوظ کریں اور دستاویزات پر جائیں",
    "ہوم پیج پر جائیں | ملازمتوں پر جائیں | میرے اکاؤنٹ پر جائیں | میری درخواستوں پر جائیں",
  ),
  hi: row(
    "प्रश्नावली पर जाएं | परीक्षा पर आगे बढ़ें | वीडियो इंटरव्यू जारी रखें | सहेजें और दस्तावेज़ों पर जाएं",
    "होम पेज पर जाएं | नौकरियों पर जाएं | मेरे खाते पर जाएं | मेरे आवेदनों पर जाएं",
  ),
  bn: row(
    "প্রশ্নাবলিতে যান | পরীক্ষায় এগিয়ে যান | ভিডিও সাক্ষাৎকারে যান | সংরক্ষণ করে নথিতে যান",
    "হোমপেজে যান | চাকরির তালিকায় যান | আমার অ্যাকাউন্টে যান | আমার আবেদনের তালিকায় যান",
  ),
  id: row(
    "Lanjut ke kuesioner | Lanjutkan ke tes | Lanjutkan ke wawancara video | Simpan dan lanjutkan ke dokumen",
    "Lanjut ke beranda | Lanjutkan ke daftar lowongan | Lanjut ke akun saya | Lanjut ke riwayat lamaran",
  ),
  ms: row(
    "Teruskan ke soal selidik | Pergi ke ujian | Teruskan ke temu duga video | Simpan dan teruskan ke dokumen",
    "Teruskan ke laman utama | Teruskan ke senarai jawatan | Pergi ke akaun saya | Pergi ke senarai permohonan",
  ),
  vi: row(
    "Tiếp tục đến bảng câu hỏi | Chuyển đến bài kiểm tra | Tiếp tục với phỏng vấn video | Lưu và tiếp tục đến tài liệu",
    "Tiếp tục đến trang chủ | Tiếp tục tìm việc làm | Đi đến tài khoản của tôi | Đi đến lịch sử ứng tuyển",
  ),
  ja: row(
    "アンケートへ進む | 適性検査に進む | 動画面接へ | 保存して書類へ進む",
    "トップページへ | 求人一覧へ進む | マイページへ進む | 応募履歴へ",
  ),
  ko: row(
    "설문으로 계속하기 | 테스트로 이동 | 화상 면접 계속하기 | 저장하고 서류로 이동",
    "홈으로 이동 | 채용 공고로 이동 | 내 계정으로 이동 | 지원 현황으로 이동",
  ),
  zh: row(
    "继续填写问卷 | 前往测评 | 進入視訊面試 | 保存并继续上传材料",
    "前往首页 | 继续浏览职位 | 前往我的帳戶 | 前往申请记录",
  ),
  th: row(
    "ไปที่แบบสอบถาม | ดำเนินการต่อไปยังแบบทดสอบ | ไปยังการสัมภาษณ์ทางวิดีโอ | บันทึกและไปที่เอกสาร",
    "ไปที่หน้าแรก | ไปที่ตำแหน่งงาน | ไปที่บัญชีของฉัน | ไปที่ประวัติการสมัคร",
  ),
};
