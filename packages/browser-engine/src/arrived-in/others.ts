// Hungarian, Greek, Turkish, Hebrew, Persian, Urdu, Hindi, Bengali, Indonesian, Malay and Vietnamese.
import type { ArrivedWords } from "./words.ts";

type Others = "hu" | "el" | "tr" | "he" | "fa" | "ur" | "hi" | "bn" | "id" | "ms" | "vi";

export const OTHERS: Readonly<Record<Others, ArrivedWords>> = {
  hu: {
    says: "(?:a |az ön )?(?:jelentkezését|jelentkezésedet|jelentkezésed|pályázatát|pályázatodat) (?:sikeresen )?(?:megkaptuk|elküldtük|rögzítettük|fogadtuk)|megkaptuk (?:a )?(?:jelentkezését|jelentkezésedet|jelentkezésed|pályázatát|pályázatodat)|(?:a |az )?(?:jelentkezés|pályázat) sikeresen (?:elküldve|elküldtük|beküldve)|(?:sikeresen jelentkeztél|sikeresen jelentkezett) (?:az állásra|a pozícióra)",
    leads: "köszönjük|gratulálunk|kész|siker",
    greets: "kedves|szia|tisztelt|jó napot",
    sends:
      "(?:jelentkezés|pályázat|önéletrajz|űrlap) (?:elküldése|beküldése|benyújtása)|elküldés|küldés|elküldöm|beküldés",
    applies: "jelentkezem|jelentkezés|jelentkezés az állásra|megpályázom",
    moves:
      "tovább|következő|következő lépés|következő oldal|folytatás|tovább a következő lépésre|mentés és (?:tovább|folytatás)",
    goes: "(?:mentés és )?(?:tovább|folytatás)|ugrás",
    goesLast: "folytatása",
    to: "a|az|vissza|saját|összes|többi|nyitott|további",
    ends: "(?:fő|kezdő|nyitó|web|karrier)(?: ?oldal| ?lap)\\p{L}*|honlap\\p{L}*|címlap\\p{L}*|állás(?:ok|okhoz|okra|hirdetés\\p{L}*|ajánlat\\p{L}*|keresés\\p{L}*|lista|listához)|pozíciók\\p{L}*|keresés\\p{L}*|böngészés\\p{L}*|fiók\\p{L}*|jelentkezéseim\\p{L}*|jelentkezések\\p{L}*|pályázataim\\p{L}*",
    not: "nem|ne|nincs|nélkül|soha|senki|semmi|sem",
    got: "\\p{L}*(?:kaptuk|küldtük|küldve|rögzít\\p{L}*|fogadtuk|érkezett|kaptunk)|\\p{L}*(?:küldeni|küldenünk|fogadni|fogadnunk)|teljes|kész|befejezett",
    denies:
      "hiba|hibá\\p{L}*|sikertelen\\p{L}*|nem sikerült|érvénytelen\\p{L}*|próbálja (?:meg )?újra|próbáld (?:meg )?újra|újra|hiányos\\p{L}*|befejez\\p{L}*|véglegesít\\p{L}*|töltse ki|töltsd ki|piszkozat\\p{L}*|vázlat|lejárt|lezárt\\p{L}*|lezárult|már nem|már jelentkezett|már jelentkeztél|erősítse meg|erősítsd meg|kódot|majdnem kész|\\p{N}+ lépés \\p{N}+|kötelező mező\\p{L}*|nem tudtuk|nem lehetett|nem lehet|nem teljes|kitölteni|megerősíteni|megerősítéséhez|megerősítse|igazolja|igazold|igazolni|igazolásához|hitelesítse|ellenőrizze|ellenőrizd|sajnos",
    trouble:
      "probléma (?:merült fel|lépett fel|történt|adódott|van)|(?:technikai|műszaki) problém\\p{L}*",
    stillSends:
      "^küldés folyamatban$|(?:jelentkezés\\p{L}*|pályázat\\p{L}*) (?:el)?küldése folyamatban",
    mayCome: "ha|amennyiben|nincs",
    mayEnd: " (?:esetén|nélkül)(?= |$)",
    alone:
      "(?:interjú|első interjú|állásinterjú|ajánlat|felvétel)|(?:jelentkezéseim|pályázataim|jelentkezések)(?: \\p{N}+)?|(?:jelentkezés )?visszavonása",
  },
  el: {
    says: "η αιτηση (?:σασ|σου) (?:υποβληθηκε|εσταλη|σταλθηκε|ληφθηκε|καταχωρηθηκε|εχει υποβληθει|εχει ληφθει|εχει σταλει)(?: με επιτυχια| επιτυχωσ)?|(?:λαβαμε|εχουμε λαβει) την αιτηση (?:σασ|σου)|η αιτηση (?:υποβληθηκε|σταλθηκε) (?:με επιτυχια|επιτυχωσ)|επιτυχησ υποβολη αιτησησ",
    leads: "ευχαριστουμε|σασ ευχαριστουμε|συγχαρητηρια|ετοιμο",
    greets: "γεια σασ|γεια σου|αγαπητε|αγαπητη|καλημερα",
    sends:
      "(?:υποβολη|αποστολη) (?:τησ )?(?:αιτησησ|βιογραφικου|φορμασ)?|υποβολη|αποστολη|υποβαλετε την αιτηση(?: σασ)?|στειλε την αιτηση",
    applies: "κανε αιτηση|καντε αιτηση|αιτηση τωρα",
    moves: "επομενο|επομενη|επομενο βημα|επομενη σελιδα|συνεχεια|συνεχιστε|αποθηκευση και συνεχεια",
    goes: "(?:αποθηκευση και )?(?:συνεχεια|συνεχιστε|συνεχισε)|μεταβαση|μεταβειτε",
    to: "στο|στον|στη|στην|στισ|στα|με|το|τη|την|τον|τισ|τα|προσ|για|του|τησ|των|μου|σασ|μασ|ολεσ|αλλεσ|πισω",
    ends: "αρχικη(?: σελιδα)?|κεντρικη(?: σελιδα)?|ιστοσελιδα|ιστοτοπο|σελιδα καριερασ|(?:ανοιχτεσ |διαθεσιμεσ )?(?:θεσεισ|αγγελιεσ|προσφορεσ)(?: εργασιασ)?|αναζητηση(?: (?:θεσεων )?εργασιασ)?|περιηγηση|λιστα (?:των )?(?:θεσεων|αγγελιων|αιτησεων)(?: εργασιασ)?|λογαριασμο|αιτησεισ",
    not: "δεν|μην|μη|οχι|ποτε|χωρισ|κανεισ|κανενα|τιποτα",
    got: "υποβληθ\\p{L}*|εσταλη|σταλ\\p{L}*|ληφθ\\p{L}*|λαβ\\p{L}*|καταχωρηθ\\p{L}*|υποβολη|υποβαλουμε|αποστολη|στειλουμε|λαβουμε|παραλαβ\\p{L}*|ολοκληρωθ\\p{L}*|ολοκληρωμενη|πληρησ|ετοιμη",
    denies:
      "σφαλμα\\p{L}*|λαθοσ|λαθη|απετυχε|αποτυχια|μη εγκυρ\\p{L}*|δοκιμαστε ξανα|προσπαθηστε ξανα|ξανα|ελλιπ\\p{L}*|ολοκληρωστε|για να ολοκληρωσετε|συμπληρωστε|προχειρ\\p{L}*|εληξε|εχει λη[ξγ]\\p{L}*|εκλεισε|κλειστη|δεν ειναι πλεον|επιβεβαιωστε|επαληθευστε|εισαγετε τον κωδικο|εχετε ηδη|σχεδον ετοιμο|βημα \\p{N}+ (?:απο )?\\p{N}+|υποχρεωτικ\\p{L}* πεδι\\p{L}*|δεν μπορεσαμε|δεν ηταν δυνατ\\p{L}*|αδυνατ\\p{L}*|ολοκληρωση|ολοκληρωσησ|ολοκληρωσετε|ολοκληρωσε|συμπληρωσετε|επιβεβαιωσετε|επιβεβαιωσε|επαληθευσετε|επαληθευσε|επαληθευση|ελεγξτε|δυστυχωσ",
    trouble:
      "(?:παρουσιαστηκε|προεκυψε|υπηρξε|υπαρχει) (?:ενα )?(?:\\p{L}+ )?προβλημα|τεχνικα προβληματα",
    stillSends:
      "^(?:αποστολη σε εξελιξη|γινεται αποστολη)$|αιτηση (?:σασ|σου) (?:αποστελλεται|υποβαλλεται)",
    mayCome: "αν|εαν|σε περιπτωση|τυχον|κανενα|χωρισ",
    alone:
      "(?:συνεντευξη|πρωτη συνεντευξη|προσφορα|προσληψη)|(?:οι αιτησεισ (?:μου|σασ))(?: \\p{N}+)?|αιτησεισ|αποσυρση(?: αιτησησ)?",
  },
  tr: {
    says: "başvurunuz (?:başarıyla )?(?:alindi|alinmiştir|gönderildi|gönderilmiştir|iletildi|iletilmiştir|ulaşti|bize ulaşti|tamamlandi|tamamlanmiştir|kaydedilip iletildi)|başvurunuzu (?:başarıyla )?aldik|başvuru (?:başarıyla )?(?:gönderildi|tamamlandi)|başarıyla başvurdunuz",
    leads: "teşekkürler|teşekkür ederiz|tebrikler|tamam|harika",
    greets: "merhaba|sayin|sevgili",
    sends:
      "(?:başvuruyu|başvurumu|formu|özgeçmişi) (?:gönder|tamamla|ilet)|gönder|başvuruyu tamamla|başvuru yap ve gönder",
    applies: "başvur|başvuru yap|hemen başvur|şimdi başvur",
    moves:
      "ileri|sonraki|sonraki adim|sonraki sayfa|devam|devam et|kaydet ve devam et|kaydet ve ilerle",
    goesLast: "devam|devam et|devam edin|geç|geçin|git|gidin|ilerle|ilerleyin",
    to: "ile|tüm|diğer|açık|benim|yeniden",
    ends: "ana ?sayfa\\p{L}*|web ?site\\p{L}*|site\\p{L}*|kariyer (?:sayfa|site|portal)\\p{L}*|(?:iş )?(?:ilan|pozisyon)lar\\p{L}*|(?:iş )?ilan listesi\\p{L}*|işler\\p{L}*|(?:iş )?arama\\p{L}*|(?:ilanlara )?(?:göz atmaya|gezinmeye|bakmaya)|hesap|hesab\\p{L}*|başvurular\\p{L}*|geri",
    // Turkish says no inside its verbs, as in "alınmadı" and "gönderilemedi".
    not: "değil|yok|hiç|\\p{L}+(?:madi|medi|mamiş\\p{L}*|memiş\\p{L}*|amadi|emedi|amadik|emedik|madik|medik|miyor|miyor\\p{L}*|mayacak|meyecek)|henüz|olmadan",
    got: "alin\\p{L}*|aldik|al[ma]m?\\p{L}*|gönderil\\p{L}*|iletil\\p{L}*|iletim|ulaş\\p{L}*|tamamlan\\p{L}*|gönder\\p{L}*|ilet\\p{L}*|tamamla\\p{L}*|aldi\\p{L}*",
    denies:
      "hata|hatasi|hatali|başarisiz\\p{L}*|geçersiz\\p{L}*|tekrar deneyin|yeniden deneyin|tekrar|eksik|tamamlayin|tamamlamak için|doldurun|taslak|taslağ\\p{L}*|süresi dol\\p{L}*|kapan\\p{L}*|kapali|artik|onaylayin|doğrulayin|kodu girin|daha önce başvur\\p{L}*|zaten|neredeyse|adim \\p{N}+ \\p{N}+|\\p{N}+ adim|zorunlu alan\\p{L}*|gönderemedik|alamadik|mümkün olmadi|tamamlayiniz|tamamlamaniz|tamamlayabil\\p{L}*|bitirin|bitirmek|doğrula|doğrulamak|doğrulamaniz|doğrulayiniz|onayla|onaylamak|onaylamaniz|onaylayiniz|kontrol edin|maalesef|yarim",
    trouble:
      "bir sorun|sorun (?:oluştu|yaşandi|çikti|var|yaşiyoruz|meydana geldi)|teknik (?:bir )?(?:sorun|ariza)",
    stillSends: "başvurunuz (?:şu anda |şimdi )?gönderiliyor|^gönderiliyor$",
    mayCome: "eğer|herhangi",
    mayEnd:
      " (?:yok|olmadan|durumunda|halinde|olmasi (?:durumunda|halinde)|(?:\\p{L}+ )?(?:var|ol|yaş|çik|karşilaş)\\p{L}*s[ae](?:niz|n|k|m)?)(?= |$)",
    alone:
      "(?:mülakat|ilk görüşme|görüşme|teklif|iş teklifi|işe alim)|(?:başvurularim|başvurular|tüm başvurular)(?: \\p{N}+)?|(?:başvuruyu )?geri çek",
  },
  he: {
    says: "מועמדותך (?:התקבלה|נשלחה|הוגשה|נקלטה)(?: בהצלחה)?|המועמדות (?:שלך )?(?:התקבלה|נשלחה|הוגשה|נקלטה) בהצלחה|המועמדות שלך (?:התקבלה|נשלחה|הוגשה|נקלטה)|קיבלנו את (?:מועמדותך|המועמדות שלך)|הגשת מועמדות בהצלחה",
    leads: "תודה|תודה רבה|מזל טוב|מעולה|ברכות",
    greets: "שלום|היי|לכבוד",
    sends:
      "(?:שליחת|שלח|שלחו|הגשת|הגש|הגישו|שליחה) (?:ה)?(?:מועמדות|קורות חיים|טופס)|שליחה|שלח|שלחו|הגשה",
    applies: "הגשת מועמדות עכשיו|להגשת מועמדות",
    moves: "הבא|לשלב הבא|השלב הבא|המשך|המשיכו|להמשך|שמור והמשך|שמירה והמשך|לעמוד הבא",
    goes: "(?:(?:שמור|שמירה) ו)?המשך|המשיכו|המשיכי|להמשך|להמשיך|מעבר|עבור|עברו|לעבור",
    to: "אל|עם|את|של|שלי|שלך|שלנו|כל|עוד",
    ends: "[לבה]?ה?(?:(?:דף|עמוד) (?:הבית|בית|הראשי|הקריירה|המשרות)|אתר(?: ה?(?:חברה|קריירה|דרושים))?|משרות(?: ה?(?:פתוחות|פנויות|נוספות))?|רשימת ה?משרות|חיפוש(?: ה?(?:משרות|עבודה))?|חפש(?: ה?(?:משרות|עבודה))?|גלוש|חשבון|אזור האישי|מועמדויות)",
    not: "לא|אין|אינ\\p{L}*|טרם|בלי|ללא|אף|מעולם",
    got: "[הו]?ש?התקבל\\p{L}*|נשלח\\p{L}*|הוגש\\p{L}*|נקלט\\p{L}*|קיבלנו|הגיע\\p{L}*|לשלוח|לקבל|להגיש|לקלוט|הושלמ\\p{L}*|הסתיימ\\p{L}*|מוכנה|מלאה|לאשר (?:את )?ה?קבל\\p{L}*",
    denies:
      "שגיאה|שגיאות|נכשל\\p{L}*|השתבש\\p{L}*|תקלה|לא תקי\\p{L}*|נסה שוב|נסו שוב|שוב|חלקי\\p{L}*|להשלמת|השלם|השלימו|כדי להשלים|טיוטה|טיוטת|פג|פגה|נסגרה|סגורה|כבר לא|כבר הגשת|אשר את|אמת את|אשרו|הזן את הקוד|הזינו את הקוד|כמעט סיימ\\p{L}*|שלב \\p{N}+ (?:מתוך )?\\p{N}+|שדה חובה|שדות חובה|לא הצלחנו|לא ניתן|לסיים|לסיום|סיימו|סיים|להשלים|לאשר(?! (?:את )?ה?קבל)|לאמת|אמתו|אמתי|אשרי|אשר|בדקו|לצערנו",
    trouble: "(?:אירעה|הייתה|נוצרה|התרחשה|יש|קיימת) (?:\\p{L}+ )?בעיה|נתקלנו בבעיה|בעיות טכניות",
    stillSends:
      "^(?:שולח|שולחים)$|(?:המועמדות(?: שלך)?|מועמדותך) (?:נשלחת|בתהליך שליחה)(?= כעת| עכשיו|$)",
    mayCome: "אם|במקרה|במידה|[בל]?כל בעי\\p{L}+|ללא|בלי|אין בעי\\p{L}+",
    alone:
      "(?:ראיון|ראיון עבודה|ראיון ראשון|הצעה|הצעת עבודה|קליטה)|(?:המועמדויות שלי|מועמדויות)(?: \\p{N}+)?|(?:הסרת|ביטול) מועמדות",
  },
  fa: {
    says: "(?:درخواست|تقاضای) (?:شما|شما برای این شغل|شغلی شما|همکاری شما) (?:با موفقیت )?(?:ارسال شد|ثبت شد|دریافت شد|ارسال شده است|ثبت شده است|دریافت شده است)|درخواست (?:شما )?با موفقیت (?:ارسال|ثبت|دریافت) شد|(?:ما )?درخواست شما را دریافت کردیم",
    leads: "متشکریم|با تشکر|سپاسگزاریم|ممنون|تبریک",
    greets: "سلام|کاربر گرامی",
    sends: "(?:ارسال|ثبت|فرستادن) (?:درخواست|رزومه|فرم|نهایی|تقاضا)|ارسال|ارسال درخواست همکاری",
    applies: "درخواست همکاری|درخواست شغل",
    moves: "بعدی|مرحله بعد|مرحله بعدی|صفحه بعد|صفحه بعدی|ادامه|ذخیره و ادامه",
    goes: "(?:ذخیره و )?ادامه|رفتن|انتقال",
    goesLast: "بروید|برو",
    to: "به|با|در|از|من|شما|خود|ما|همه|سایر|دیگر|دادن|مشاهده",
    ends: "صفحه (?:اصلی|نخست|خانه|فرصت های شغلی)|خانه|سایت|وب ?سایت|(?:(?:لیست|فهرست|جستجوی|جستجو در) )?(?:مشاغل|شغل ها|فرصت های شغلی|آگهی ها|آگهی های (?:شغلی|استخدام)|موقعیت های شغلی)|جستجو|حساب(?: کاربری)?|(?:(?:لیست|فهرست) )?درخواست ?های?",
    not: "نه|هیچ|بدون|هنوز|هرگز|عدم|ن(?:شد\\p{L}*|کرد\\p{L}*|یست\\p{L}*|می)|نمی\\p{L}*",
    got: "ارسال|ثبت|دریافت|فرستاد\\p{L}*|رسید\\p{L}*|کامل|تمام|نهایی",
    denies:
      "خطا\\p{L}*|اشتباه\\p{L}*|ناموفق|نامعتبر|دوباره|مجددا|مجدد|ناقص|تکمیل|کامل کنید|پیش نویس|پیشنویس|منقضی|بسته شد\\p{L}*|پایان یافت\\p{L}*|دیگر|تایید کنید|تأیید کنید|کد را وارد|قبلا|مرحله \\p{N}+ (?:از )?\\p{N}+|فیلد\\p{L}* (?:اجباری|الزامی)|نتوانست\\p{L}*|امکان پذیر|ممکن نشد|اتمام|تمام کنید|کامل (?:نشده|نیست|نمایید|کردن)|برای کامل|تایید (?:نمایید|فرمایید|کردن)|برای تایید|راستی آزمایی|اعتبارسنجی|متاسفانه|بررسی کنید",
    trouble: "مشکلی|مشکل (?:پیش آمد\\p{L}*|رخ داد\\p{L}*|به وجود آمد\\p{L}*|وجود دارد)|مشکل فنی",
    stillSends:
      "^(?:در حال ارسال|در حال ارسال است)$|در حال ارسال درخواست|درخواست (?:شما )?در حال ارسال",
    mayCome: "اگر|در صورت|چنانچه|هر گونه|هرگونه|هیچ|بدون",
    mayEnd: " (?:نیست|نبود|وجود ندارد|پیش نیامد\\p{L}*)(?= |$)",
    alone:
      "(?:مصاحبه|مصاحبه اول|پیشنهاد شغلی|پیشنهاد|استخدام)|(?:درخواست های من|درخواستهای من|رزومه های ارسالی)(?: \\p{N}+)?|(?:لغو|انصراف از) درخواست",
  },
  ur: {
    says: "آپ کی درخواست (?:کامیابی سے )?(?:موصول ہو گئی(?: ہے)?|موصول ہوگئی(?: ہے)?|جمع ہو گئی(?: ہے)?|جمع ہوگئی(?: ہے)?|بھیج دی گئی(?: ہے)?|جمع کر دی گئی(?: ہے)?)|ہمیں آپ کی درخواست (?:موصول ہو گئی|مل گئی)(?: ہے)?",
    leads: "شکریہ|بہت شکریہ|مبارک ہو",
    greets: "السلام علیکم|محترم|محترمہ",
    sends: "درخواست (?:جمع کریں|بھیجیں|جمع کرائیں)|جمع کریں|بھیجیں|ارسال کریں",
    applies: "درخواست دیں|ابھی درخواست دیں",
    moves: "اگلا|آگے|اگلا مرحلہ|اگلا صفحہ|جاری رکھیں|محفوظ کریں اور جاری رکھیں",
    goesLast: "جائیں|جاری رکھیں|بڑھیں",
    to: "پر|کی|کے|کو|طرف|ساتھ|میں|میرے|میری|اپنے|اپنی|تمام|مزید|دیگر|آگے|واپس|دیکھنا",
    ends: "ہوم(?: پیج)?|مرکزی صفح\\p{L}*|سرورق|ویب ?سائٹ|(?:ملازمتوں|نوکریوں|ملازمتیں|نوکریاں|آسامیوں|اسامیوں)(?: کی (?:فہرست|تلاش))?|تلاش|اکاؤنٹ|درخواستوں(?: کی فہرست)?|درخواستیں|واپس",
    not: "نہیں|نہ|کبھی|بغیر|ابھی تک|کوئی",
    got: "موصول|جمع|بھیج\\p{L}*|مل|ملی|مکمل|پوری",
    denies:
      "خرابی|غلطی|غلط|ناکام\\p{L}*|دوبارہ|نامکمل|مکمل کریں|مکمل کرنے|مسودہ|ختم ہو|بند|تصدیق کریں|کوڈ درج|پہلے ہی|پہلے سے|تقریبا|مرحلہ \\p{N}+ \\p{N}+|مرحلہ \\p{N}+ از|لازمی|مکمل (?:کیجیے|کیجئے|کرنا|فرمائیں)|پوری کریں|تصدیق (?:کیجیے|کیجئے|کرنا|کرنے|فرمائیں)|چیک کریں|بدقسمتی|باقی (?:ہے|ہیں)",
    trouble: "مسئلہ (?:پیش آیا|پیش آ گیا|پیش آگیا|درپیش ہے|ہوا|ہو گیا|ہوگیا)",
    stillSends: "درخواست (?:بھیجی|جمع کی) جا رہی ہے",
    mayCome: "اگر|بغیر",
    alone:
      "(?:انٹرویو|پہلا انٹرویو|پیشکش|ملازمت کی پیشکش)|(?:میری درخواستیں|درخواستیں)(?: \\p{N}+)?|درخواست واپس لیں",
  },
  hi: {
    says: "(?:आपका|आप का) आवेदन (?:सफलतापूर्वक )?(?:प्राप्त हो गया(?: है)?|मिल गया(?: है)?|जमा हो गया(?: है)?|जमा कर दिया गया(?: है)?|भेज दिया गया(?: है)?|भेजा गया(?: है)?|सबमिट हो गया(?: है)?|दर्ज हो गया(?: है)?)|हमें (?:आपका|आप का) आवेदन (?:प्राप्त हो गया|मिल गया|प्राप्त हुआ)(?: है)?|आवेदन सफलतापूर्वक (?:जमा|सबमिट|प्राप्त) (?:हो गया|हुआ|किया गया)(?: है)?",
    leads: "धन्यवाद|बहुत धन्यवाद|बधाई हो|बधाई",
    greets: "नमस्ते|नमस्कार|प्रिय",
    sends: "आवेदन (?:जमा करें|भेजें|सबमिट करें|जमा करे)|जमा करें|भेजें|सबमिट करें|(?:फ़ॉर्म|फॉर्म) जमा करें",
    applies: "आवेदन करें|अभी आवेदन करें|अप्लाई करें",
    moves: "आगे|आगे बढ़ें|अगला|अगला चरण|अगला पृष्ठ|जारी रखें|सहेजें और (?:आगे बढ़ें|जारी रखें)",
    goesLast: "जाएं|जाएँ|जायें|बढ़ें|जारी रखें",
    to: "पर|में|की|के|को|से|साथ|ओर|आगे|मेरे|मेरी|अपने|अपनी|सभी|अन्य|और",
    ends: "होम(?: ?पेज)?|मुख्य पृष्ठ|मुखपृष्ठ|वेबसाइट|साइट|(?:करियर|कैरियर) (?:पेज|पृष्ठ|साइट)|(?:नौकरियों|नौकरियां|नौकरियाँ|नौकरी|जॉब्स|पदों|रिक्तियों)(?: की (?:सूची|खोज|तलाश))?|(?:(?:नौकरियां|नौकरियाँ|जॉब्स) )?(?:खोजना|देखना|ब्राउज़ करना)|खोज|खाते|खाता|अकाउंट|आवेदनों(?: की सूची)?|वापस|पीछे",
    not: "नहीं|न|ना|मत|कभी|बिना|अभी तक|कोई",
    got: "प्राप्त|मिल\\p{L}*\\p{M}*|मिला|मिली|जमा|भेज\\p{L}*\\p{M}*|भेजा|सबमिट|दर्ज|पूरा|पूरी|पूर्ण",
    denies:
      "त्रुटि|गलती|गलत|ग़लत|असफल|विफल|अमान्य|फिर से|दोबारा|पुनः|अधूरा|अधूरी|अपूर्ण|पूरा करें|पूरा करने|ड्राफ्ट|ड्राफ़्ट|मसौदा|समाप्त|बंद|पुष्टि करें|सत्यापित करें|कोड दर्ज|पहले ही|पहले से|लगभग|चरण \\p{N}+ \\p{N}+|\\p{N}+ में से|अनिवार्य|पूरा (?:कीजिए|कीजिये|करना)|पूर्ण (?:करें|करने|कीजिए)|सत्यापित (?:कीजिए|कीजिये|करना|करने)|सत्यापन|पुष्टि (?:कीजिए|कीजिये|करना)|जाँचें|दुर्भाग्य",
    trouble: "समस्या (?:आई|हुई|आ गई|हो गई|है)",
    stillSends: "आवेदन (?:भेजा|जमा किया) जा रहा है",
    mayCome: "अगर|यदि|बिना",
    alone:
      "(?:साक्षात्कार|इंटरव्यू|पहला साक्षात्कार|प्रस्ताव|नौकरी का प्रस्ताव|नियुक्ति)|(?:मेरे आवेदन|सभी आवेदन|आपके आवेदन)(?: \\p{N}+)?|आवेदन वापस लें",
  },
  bn: {
    says: "আপনার আবেদন(?:টি|পত্র|পত্রটি)? (?:সফলভাবে )?(?:জমা হয়েছে|জমা দেওয়া হয়েছে|গৃহীত হয়েছে|পাঠানো হয়েছে|পাওয়া গেছে|সম্পন্ন হয়েছে)|আমরা আপনার আবেদন(?:টি|পত্র|পত্রটি)? পেয়েছি",
    leads: "ধন্যবাদ|অনেক ধন্যবাদ|অভিনন্দন",
    greets: "প্রিয়|নমস্কার|আসসালামু আলাইকুম",
    sends: "আবেদন (?:জমা দিন|পাঠান)|জমা দিন|পাঠান|সাবমিট করুন",
    applies: "আবেদন করুন|এখনই আবেদন করুন",
    moves: "পরবর্তী|পরবর্তী ধাপ|পরের ধাপ|পরের পৃষ্ঠা|এগিয়ে যান|চালিয়ে যান|সংরক্ষণ করে এগিয়ে যান",
    goesLast: "যান|এগিয়ে যান|চালিয়ে যান|অব্যাহত রাখুন",
    to: "আমার|আপনার|সব|সকল|অন্যান্য|আরও|দিকে|নিয়ে|ফিরে",
    ends: "(?:হোম ?পেজ|হোম ?পেইজ|হোম|(?:মূল|প্রধান|প্রথম) পাতা|ওয়েবসাইট|সাইট|ক্যারিয়ার (?:পেজ|পাতা)|চাকরি|চাকরির (?:তালিকা|খোঁজ)|চাকরি (?:খোঁজা|দেখা)|অ্যাকাউন্ট|আবেদনের তালিকা|আবেদনসমূহ)[\\p{L}\\p{M}]{0,3}|ফিরে|পিছনে|পেছনে",
    not: "না|নি|নেই|নয়|কখনো|ছাড়া|এখনো|এখনও|\\p{L}[\\p{L}\\p{M}]*নি",
    got: "জমা|গৃহীত|পাঠা[\\p{L}\\p{M}]*|পাওয়া|পাই|পাইনি|পেয়েছি|পৌঁছ[\\p{L}\\p{M}]*|সম্পন্ন|সম্পূর্ণ|শেষ",
    denies:
      "ত্রুটি|ভুল|ব্যর্থ|অবৈধ|আবার|পুনরায়|অসম্পূর্ণ|সম্পূর্ণ করুন|সম্পূর্ণ করতে|খসড়া|মেয়াদ|বন্ধ|নিশ্চিত করুন|যাচাই করুন|কোড লিখুন|কোড দিন|ইতিমধ্যে|ইতোমধ্যে|আগেই|প্রায়|ধাপ \\p{N}+ \\p{N}+|আবশ্যক|(?:শেষ|সম্পন্ন) (?:করতে|করুন|করার)|সম্পূর্ণ করার|যাচাই করতে|নিশ্চিত করতে|দুঃখিত",
    trouble: "সমস্যা (?:হয়েছে|হয়েছিল|দেখা দিয়েছে|ঘটেছে)",
    stillSends: "আবেদন(?:টি|পত্র|পত্রটি)? (?:পাঠানো|জমা দেওয়া) হচ্ছে",
    mayCome: "যদি",
    alone:
      "(?:সাক্ষাৎকার|ইন্টারভিউ|প্রথম সাক্ষাৎকার|প্রস্তাব|নিয়োগ)|(?:আমার আবেদন|আমার আবেদনসমূহ|আপনার আবেদনসমূহ)(?: \\p{N}+)?|আবেদন প্রত্যাহার",
  },
  id: {
    says: "lamaran (?:anda|kamu) (?:telah|sudah|berhasil|telah berhasil|sudah berhasil) (?:berhasil )?(?:dikirim|dikirimkan|terkirim|diterima|kami terima)|(?:kami telah menerima|kami sudah menerima) lamaran (?:anda|kamu)|lamaran berhasil (?:dikirim|terkirim)",
    leads: "terima kasih|selamat|berhasil|sukses",
    greets: "halo|hai|yth|kepada",
    at: "di|ke",
    sends: "kirim (?:lamaran|lamaran saya|berkas|formulir)|kirim|kirimkan|ajukan lamaran|ajukan",
    applies: "lamar|lamar sekarang|lamar pekerjaan ini|daftar lowongan",
    moves:
      "berikutnya|selanjutnya|langkah berikutnya|langkah selanjutnya|halaman berikutnya|lanjut|lanjutkan|simpan dan lanjutkan",
    goes: "(?:simpan dan )?(?:lanjutkan|lanjut|teruskan)|pergi|menuju|ke",
    to: "ke|dengan|di|dari|semua|lainnya|anda|saya|kamu|kami|mencari|cari|melihat|lihat|menjelajahi",
    ends: "beranda|halaman (?:utama|beranda|karier|karir|depan|lowongan)|situs(?: web)?|website|(?:(?:daftar|pencarian) )?(?:lowongan|pekerjaan)(?: kerja)?|pencarian|akun|(?:daftar|riwayat|semua) lamaran",
    not: "tidak|belum|bukan|tanpa|jangan|tak",
    got: "dikirim\\p{L}*|terkirim|diterima|terima(?! kasih)|menerima|mengirim\\p{L}*|selesai|lengkap|tuntas",
    denies:
      "kesalahan|galat|error|gagal|tidak valid|coba lagi|ulangi|belum lengkap|tidak lengkap|lengkapi|selesaikan|untuk menyelesaikan|draf|draft|kedaluwarsa|kadaluarsa|ditutup|tidak lagi|konfirmasi (?:email|alamat)|verifikasi|masukkan kode|sudah pernah|hampir selesai|langkah \\p{N}+ (?:dari )?\\p{N}+|wajib diisi|menyelesaikan|melengkapi|tuntaskan|konfirmasikan|konfirmasi akun|mengonfirmasi (?:email|alamat)|memverifikasi|(?:periksa|cek) (?:email|kotak)|sayangnya|maaf",
    trouble: "(?:terjadi|ada|mengalami|terdapat) (?:\\p{L}+ )?masalah|masalah teknis",
    stillSends:
      "^(?:sedang (?:mengirim|dikirim)|mengirim)$|lamaran (?:anda |kamu )?sedang dikirim|sedang mengirim lamaran",
    mayCome:
      "jika|kalau|apabila|bila|bilamana|sekiranya|tidak (?:ada|terjadi|berlaku|terdapat|mengalami)|tiada|tanpa|apakah|setiap|sebarang",
    alone:
      "(?:wawancara|wawancara pertama|interview|penawaran|tawaran kerja)|(?:lamaran saya|semua lamaran|lamaran anda)(?: \\p{N}+)?|(?:tarik|batalkan) lamaran",
  },
  ms: {
    says: "permohonan anda (?:telah|sudah|berjaya|telah berjaya) (?:berjaya )?(?:dihantar|diterima|dikemukakan)|kami telah menerima permohonan anda|permohonan berjaya dihantar",
    leads: "terima kasih|tahniah|berjaya",
    greets: "hai|helo|salam",
    at: "di|ke",
    sends: "hantar (?:permohonan|permohonan saya|borang)|hantar|serah permohonan",
    applies: "mohon|mohon sekarang|mohon jawatan ini",
    moves: "seterusnya|langkah seterusnya|halaman seterusnya|teruskan|sambung|simpan dan teruskan",
    goes: "(?:simpan dan )?(?:teruskan|sambung)|pergi|ke",
    to: "ke|dengan|di|dari|semua|lain|anda|saya|kami|mencari|cari|melihat|lihat|melayari",
    ends: "(?:laman|halaman) (?:utama|web|kerjaya)|(?:(?:senarai|carian) )?(?:jawatan|pekerjaan|kerja)(?: kosong)?|carian|akaun|(?:senarai|sejarah|semua) permohonan",
    not: "tidak|belum|bukan|tanpa|jangan|tak",
    got: "dihantar|diterima|menerima|dikemukakan|menghantar|hantar|selesai|lengkap|siap",
    denies:
      "ralat|kesilapan|gagal|tidak sah|cuba lagi|cuba semula|semula|tidak lengkap|belum lengkap|lengkapkan|untuk melengkapkan|draf|tamat tempoh|ditutup|tidak lagi|sahkan|masukkan kod|sudah pernah|hampir siap|langkah \\p{N}+ (?:daripada )?\\p{N}+|wajib diisi|menyelesaikan|melengkapkan|selesaikan|mengesahkan|semak (?:e mel|emel)|malangnya|maaf",
    trouble: "(?:berlaku|ada|terdapat|mengalami) (?:\\p{L}+ )?masalah|masalah (?:berlaku|teknikal)",
    stillSends:
      "^sedang (?:menghantar|dihantar)$|permohonan (?:anda )?sedang dihantar|sedang menghantar permohonan",
    mayCome:
      "jika|kalau|apabila|bila|bilamana|sekiranya|tidak (?:ada|terjadi|berlaku|terdapat|mengalami)|tiada|tanpa|apakah|setiap|sebarang",
    alone:
      "(?:temu duga|temuduga|temu duga pertama|tawaran|tawaran kerja)|(?:permohonan saya|semua permohonan)(?: \\p{N}+)?|(?:tarik balik|batalkan) permohonan",
  },
  vi: {
    says: "(?:đơn ứng tuyển|đơn|hồ sơ ứng tuyển) của (?:bạn|anh chị) đã (?:được )?(?:gửi|nộp|tiếp nhận|nhận|ghi nhận)(?: thành công)?|chúng tôi đã nhận được (?:đơn ứng tuyển|đơn|hồ sơ ứng tuyển) của (?:bạn|anh chị)|(?:ứng tuyển|nộp đơn|nộp hồ sơ ứng tuyển|gửi hồ sơ ứng tuyển) thành công|bạn đã ứng tuyển thành công",
    leads: "cảm ơn|cảm ơn bạn|xin cảm ơn|chúc mừng|thành công",
    greets: "xin chào|chào|kính gửi",
    sends: "(?:gửi|nộp) (?:hồ sơ|đơn|đơn ứng tuyển|cv|biểu mẫu)|gửi|nộp|gửi đi",
    applies: "ứng tuyển|ứng tuyển ngay|nộp đơn ngay",
    moves: "tiếp|tiếp theo|bước tiếp theo|trang tiếp theo|tiếp tục|lưu và tiếp tục",
    goes: "(?:lưu và )?(?:tiếp tục|tiếp)|đi|chuyển|đến|tới",
    to: "đến|tới|sang|với|vào|về|xem|tìm|tìm kiếm|duyệt|các|của|tôi|bạn|chúng|khác|tất cả",
    ends: "trang (?:chủ|web|tuyển dụng|nghề nghiệp|việc làm|chính)|website|(?:danh sách )?(?:việc làm|công việc|vị trí|tin tuyển dụng)|tìm kiếm|tìm việc|tài khoản|(?:danh sách|lịch sử) (?:hồ sơ|đơn|ứng tuyển)(?: ứng tuyển)?|việc đã ứng tuyển",
    not: "không|chưa|chẳng|đừng|không có",
    got: "gửi|nộp|nhận|tiếp nhận|hoàn thành|hoàn tất",
    denies:
      "lỗi|thất bại|không thành công|không hợp lệ|thử lại|lại sau|chưa hoàn tất|chưa đầy đủ|(?:để|vui lòng|hãy) hoàn (?:tất|thành)|bản nháp|nháp|hết hạn|đã đóng|không còn|xác nhận email|xác minh|nhập mã|đã từng|trước đó|gần xong|sắp xong|bước \\p{N}+ (?:trên |trong )?\\p{N}+|bắt buộc|không thể|chưa hoàn thành|chưa xong|cần hoàn (?:tất|thành)|xác nhận (?:địa chỉ|tài khoản)|xác thực|kiểm tra (?:email|hộp thư)|rất tiếc",
    trouble: "(?:xảy ra|có|gặp) (?:một |một số )?(?:sự cố|vấn đề)",
    stillSends:
      "^đang (?:gửi|nộp)$|đang (?:gửi|nộp) (?:đơn|hồ sơ)|(?:đơn|hồ sơ)(?: ứng tuyển)?(?: của (?:bạn|anh chị))? đang được (?:gửi|nộp)",
    mayCome: "nếu|trong trường hợp|bất kỳ|không (?:có|gặp|xảy ra)|liệu",
    alone:
      "(?:phỏng vấn|phỏng vấn vòng 1|đề nghị|thư mời nhận việc|nhận việc)|(?:hồ sơ của tôi|đơn ứng tuyển của tôi|việc đã ứng tuyển)(?: \\p{N}+)?|rút (?:hồ sơ|đơn)",
  },
};
