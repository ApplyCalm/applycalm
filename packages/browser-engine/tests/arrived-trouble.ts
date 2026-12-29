// What pages say in each language of ../src/arrived-in/: a receipt, trouble that came, trouble that
// may come, and a sending that goes on. Made-up sentences only.

/** A receipt in each language. */
export const YES = {
  en: "Thank you for applying.",
  ar: "تم استلام طلبك.",
  de: "Ihre Bewerbung ist eingegangen.",
  nl: "Uw sollicitatie is ontvangen.",
  sv: "Din ansökan har skickats.",
  no: "Søknaden din er sendt.",
  da: "Din ansøgning er sendt.",
  fi: "Hakemuksesi on lähetetty.",
  fr: "Votre candidature a été envoyée.",
  es: "Tu solicitud ha sido enviada.",
  pt: "A sua candidatura foi enviada.",
  it: "La tua candidatura è stata inviata.",
  ro: "Candidatura ta a fost trimisă.",
  pl: "Twoja aplikacja została wysłana.",
  cs: "Vaše přihláška byla odeslána.",
  sk: "Vaša žiadosť bola odoslaná.",
  bg: "Вашата кандидатура е изпратена.",
  ru: "Ваша заявка отправлена.",
  uk: "Вашу заявку надіслано.",
  hr: "Vaša prijava je poslana.",
  sr: "Ваша пријава је послата.",
  hu: "Megkaptuk a jelentkezését.",
  el: "Η αίτησή σας υποβλήθηκε.",
  tr: "Başvurunuz alındı.",
  he: "מועמדותך התקבלה.",
  fa: "درخواست شما ارسال شد.",
  ur: "آپ کی درخواست موصول ہو گئی ہے۔",
  hi: "आपका आवेदन प्राप्त हो गया है।",
  bn: "আপনার আবেদন জমা হয়েছে।",
  id: "Lamaran Anda telah dikirim.",
  ms: "Permohonan anda telah dihantar.",
  vi: "Đơn ứng tuyển của bạn đã được gửi.",
  ja: "ご応募を受け付けました。",
  ko: "지원서가 제출되었습니다.",
  zh: "您的申请已提交成功。",
  th: "ได้รับใบสมัครของคุณแล้ว",
} as const;

type Language = Exclude<keyof typeof YES, "en" | "ar">;

/** The receipt in `language`. */
export function receiptIn(language: string): string {
  const [, receipt] = Object.entries(YES).find(([of]) => of === language) ?? [];
  if (receipt === undefined) throw new Error(`no receipt in ${language}`);
  return receipt;
}

/** Trouble that came. */
export const TROUBLE: Readonly<Record<Language, readonly string[]>> = {
  de: [
    "Es ist ein Problem beim Senden aufgetreten.",
    "Zeitüberschreitung bei der Übermittlung.",
    "Beim Senden ist ein Problem aufgetreten.",
    "Es gab ein Problem mit Ihrer Bewerbung.",
    "Es gibt ein Problem mit Ihrer Bewerbung.",
  ],
  nl: ["Er is een probleem opgetreden.", "Er is een probleem met uw sollicitatie."],
  sv: [
    "Det uppstod ett problem med din ansökan om tjänsten.",
    "Din ansökan om tjänsten stoppades då det uppstod ett problem.",
    "Ett problem uppstod.",
    "Det finns ett problem med din ansökan.",
  ],
  no: [
    "Det oppstod et problem med søknaden din om jobben.",
    "Det oppstod et problem.",
    "Det er et problem med søknaden din.",
  ],
  da: [
    "Der opstod et problem med din ansøgning om jobbet.",
    "Der opstod et problem.",
    "Der er et problem med din ansøgning.",
  ],
  fi: ["Lähetyksessä ilmeni ongelma.", "Tapahtui ongelma."],
  fr: [
    "Un problème est survenu et tout est perdu.",
    "Un problème est survenu.",
    "Il y a eu un problème lors de l'envoi.",
    "Nous avons rencontré un problème.",
  ],
  es: [
    "Se ha producido un problema, ¿quieres volver?",
    "Hubo un problema al enviar tu solicitud.",
    "Hay un problema con tu solicitud.",
  ],
  pt: ["Ocorreu um problema.", "Tivemos um problema com a sua candidatura."],
  it: ["Si è verificato un problema.", "Abbiamo riscontrato un problema."],
  ro: ["A apărut o problemă.", "Am întâmpinat o problemă."],
  pl: ["Wystąpił problem.", "Napotkaliśmy problem z Twoją aplikacją."],
  cs: ["Došlo k problému.", "Vyskytl se problém."],
  sk: ["Došlo k problému.", "Vyskytol sa problém."],
  bg: ["Възникна проблем.", "Има проблем с кандидатурата ви."],
  ru: ["Возникла проблема.", "Возникли проблемы.", "Возникли проблемы при отправке."],
  uk: ["Виникла проблема.", "Виникли проблеми."],
  hr: [
    "Pojavio se problem jer nema veze s poslužiteljem.",
    "Tijekom slanja je došlo do problema.",
    "Došlo je do problema.",
    "Pojavio se problem.",
  ],
  sr: ["Током слања је дошло до проблема.", "Дошло је до проблема.", "Pojavio se problem."],
  hu: ["Probléma merült fel.", "Probléma történt a küldéskor."],
  el: ["Παρουσιάστηκε πρόβλημα.", "Υπάρχει πρόβλημα με την αίτησή σας."],
  tr: ["Bir sorun oluştu.", "Başvurunuzda bir sorun var."],
  he: ["אירעה בעיה.", "יש בעיה במועמדות שלך."],
  fa: ["مشکلی پیش آمد.", "مشکلی وجود دارد."],
  ur: ["ایک مسئلہ پیش آیا۔", "مسئلہ ہوا۔"],
  hi: ["एक समस्या हुई।", "समस्या आ गई।"],
  bn: ["একটি সমস্যা হয়েছে।"],
  id: [
    "Terjadi masalah yang tidak terduga.",
    "Terjadi masalah.",
    "Ada masalah dengan lamaran Anda.",
  ],
  ms: [
    "Berlaku masalah yang tidak dijangka.",
    "Berlaku masalah.",
    "Terdapat masalah dengan permohonan anda.",
  ],
  vi: ["Đã xảy ra sự cố không mong muốn.", "Đã xảy ra sự cố.", "Có vấn đề với đơn của bạn."],
  ja: [
    "問題が発生し応答がありませんでした。",
    "問題が発生しました。",
    "送信の際に問題が発生しました。",
  ],
  ko: ["문제가 발생했습니다.", "화면 전송 중 문제가 발생했습니다."],
  zh: ["请求超时且没有响应。", "出现问题。", "提交时出了问题。"],
  th: [
    "เกิดปัญหาที่ไม่คาดคิด",
    "เกิดปัญหาในการส่งใบสมัคร หากต้องการความช่วยเหลือ ติดต่อเรา",
    "เกิดปัญหา",
    "พบปัญหาในการส่งใบสมัคร",
  ],
};

/** Trouble that may come, or that a page offers its help with. */
export const MAY_COME: Readonly<Record<Language, readonly string[]>> = {
  de: [
    "Bei Problemen melden Sie sich.",
    "Wenn ein Problem aufgetreten ist, melden Sie sich.",
    "Sollte ein Problem aufgetreten sein, melden Sie sich.",
    "Es gab kein Problem.",
  ],
  nl: [
    "Als er een probleem is opgetreden, neem contact op.",
    "Bij technische problemen kunt u contact opnemen.",
    "Als er een probleem is, neem contact op.",
    "Mocht er een probleem zijn, bel ons.",
  ],
  sv: ["Vid tekniska problem, kontakta oss.", "Om det finns ett problem hör vi av oss."],
  no: ["Dersom du har tekniske problemer, ta kontakt.", "Hvis det er et problem, ta kontakt."],
  da: ["Ved tekniske problemer, kontakt os.", "Hvis der er et problem, så skriv til os."],
  fi: ["Jos tapahtui ongelma, ota yhteyttä.", "Jos ilmeni ongelma, ota yhteyttä."],
  fr: [
    "En cas de problème, contactez-nous.",
    "Si un problème est survenu, contactez-nous.",
    "S'il y a un problème, écrivez-nous.",
  ],
  es: [
    "Si tienes problemas técnicos, escríbenos.",
    "Sin problemas técnicos.",
    "Si tienes algún problema, escríbenos.",
    "Si hay un problema con tu solicitud, te avisamos.",
  ],
  pt: [
    "Se tiver problemas técnicos, contacte-nos.",
    "Sem problemas técnicos.",
    "Se houve um problema, escreva-nos.",
    "Caso ocorreu um problema, avise-nos.",
  ],
  it: ["Se si è verificato un problema, scrivici."],
  ro: ["Dacă a apărut o problemă, scrie-ne."],
  pl: ["Jeśli wystąpił problem, napisz do nas."],
  cs: ["Pokud se vyskytl problém, napište nám.", "Pokud došlo k problému, napište nám."],
  sk: ["Pokiaľ máte technické problémy, napíšte nám.", "Ak došlo k problému, napíšte nám."],
  bg: ["Ако има проблем, пишете ни."],
  ru: ["Если возникла проблема, напишите нам.", "Напишите нам, если возникли проблемы."],
  uk: ["Якщо виникла проблема, напишіть нам."],
  hr: ["Ako je došlo do problema, javite nam se.", "Ako se pojavio problem, javite nam se."],
  sr: ["Ако је дошло до проблема, јавите нам се."],
  hu: ["Technikai probléma esetén írjon nekünk.", "Ha probléma történt, írjon nekünk."],
  el: ["Αν υπάρχει πρόβλημα, γράψτε μας."],
  tr: [
    "Bir sorun yaşıyorsanız bize yazın.",
    "Bir sorun oluşursa bize yazın.",
    "Bir sorun yok.",
    "Bir sorun varsa bize yazın.",
    "Herhangi bir sorun oluştuysa bize yazın.",
  ],
  he: ["אם יש בעיה, כתבו לנו."],
  fa: ["مشکلی نیست.", "اگر مشکلی وجود دارد با ما تماس بگیرید."],
  ur: ["اگر کوئی مسئلہ پیش آیا تو ہمیں لکھیں۔"],
  hi: ["अगर कोई समस्या है तो हमें लिखें।"],
  bn: ["যদি সমস্যা হয়েছে তবে আমাদের লিখুন।"],
  id: ["Tidak ada masalah dengan lamaran Anda.", "Jika ada masalah, hubungi kami."],
  ms: ["Jika ada masalah, hubungi kami."],
  vi: ["Không có vấn đề với đơn của bạn.", "Nếu gặp sự cố, hãy liên hệ với chúng tôi."],
  ja: [
    "もし問題が発生したら、お知らせいただけます。",
    "問題が発生していません。",
    "問題が発生した場合は、お知らせいただけます。",
  ],
  ko: ["문제가 발생할 경우 연락 바랍니다.", "문제가 발생하면 연락 바랍니다."],
  zh: ["如果遇到问题，请联系我们。", "如遇到问题，请联系我们。", "欢迎随时向我们提出问题。"],
  th: ["ไม่พบปัญหา", "หากเกิดปัญหา ติดต่อเรา", "ถ้าพบปัญหา ติดต่อเรา"],
};

/** The application that is on its way still, and a mail that is. */
export const SENDS_STILL: Readonly<
  Partial<Record<Language, { readonly still: readonly string[]; readonly mail: readonly string[] }>>
> = {
  de: {
    still: [
      "Ihre Bewerbung wird eingereicht. Bitte warten.",
      "Ihre Bewerbung wird gerade gesendet.",
      "Ihre Bewerbung wird übermittelt.",
    ],
    mail: ["Eine Bestätigungs-E-Mail wird gesendet."],
  },
  nl: {
    still: ["Uw sollicitatie wordt verzonden."],
    mail: ["Een bevestigingsmail wordt verstuurd."],
  },
  sv: { still: ["Din ansökan skickas nu."], mail: ["Ett mejl skickas till dig."] },
  no: { still: ["Søknaden din blir sendt nå."], mail: ["En e-post blir sendt til deg."] },
  da: { still: ["Din ansøgning bliver sendt nu."], mail: ["En e-mail bliver sendt til dig."] },
  fi: { still: ["Hakemustasi lähetetään."], mail: ["Sinulle lähetetään sähköposti."] },
  fr: {
    still: [
      "Envoi en cours – veuillez patienter.",
      "Veuillez patienter pendant l'envoi de votre candidature.",
      "Envoi en cours.",
      "Envoi de votre candidature en cours.",
    ],
    mail: ["Envoi de votre e-mail de confirmation en cours."],
  },
  es: {
    still: [
      "Enviando solicitud…",
      "Envío en curso.",
      "Envío pendiente.",
      "Tu solicitud se está enviando.",
    ],
    mail: ["Se está enviando un correo a tu dirección."],
  },
  pt: {
    still: ["Envio em andamento.", "A sua candidatura está a ser enviada."],
    mail: ["Um e-mail está a ser enviado."],
  },
  it: { still: ["Invio in corso.", "La tua candidatura è in corso di invio."], mail: [] },
  ro: { still: ["Candidatura ta este în curs de trimitere."], mail: [] },
  pl: {
    still: ["Trwa wysyłanie.", "Twoja aplikacja jest wysyłana."],
    mail: ["Trwa wysyłanie wiadomości e-mail."],
  },
  cs: { still: ["Probíhá odesílání.", "Vaše přihláška se odesílá."], mail: [] },
  sk: { still: ["Prebieha odosielanie.", "Vaša žiadosť sa odosiela."], mail: [] },
  bg: { still: ["Кандидатурата ви се изпраща."], mail: ["Изпраща се имейл до вас."] },
  ru: {
    still: ["Идёт отправка.", "Ваша заявка отправляется."],
    mail: ["Вам отправляется письмо."],
  },
  uk: { still: ["Триває надсилання.", "Ваша заявка надсилається."], mail: [] },
  hr: { still: ["Slanje je u tijeku.", "Vaša prijava se šalje."], mail: [] },
  sr: { still: ["Слање је у току.", "Ваша пријава се шаље."], mail: [] },
  hu: { still: ["Küldés folyamatban.", "Jelentkezésének küldése folyamatban."], mail: [] },
  el: { still: ["Η αίτησή σας αποστέλλεται."], mail: [] },
  tr: { still: ["Başvurunuz gönderiliyor."], mail: ["E-posta gönderiliyor."] },
  he: { still: ["מועמדותך נשלחת כעת."], mail: ["הודעת אישור נשלחת אליך."] },
  fa: { still: ["درخواست شما در حال ارسال است."], mail: ["ایمیل در حال ارسال است."] },
  ur: { still: ["آپ کی درخواست بھیجی جا رہی ہے۔"], mail: [] },
  hi: { still: ["आपका आवेदन भेजा जा रहा है।"], mail: ["ईमेल भेजा जा रहा है।"] },
  bn: { still: ["আপনার আবেদন পাঠানো হচ্ছে।"], mail: ["ইমেইল পাঠানো হচ্ছে।"] },
  id: { still: ["Lamaran Anda sedang dikirim."], mail: ["Email sedang dikirim ke Anda."] },
  ms: { still: ["Permohonan anda sedang dihantar."], mail: ["E-mel sedang dihantar."] },
  vi: { still: ["Đơn của bạn đang được gửi."], mail: [] },
  ja: {
    still: ["送信中です。", "応募を送信しています。"],
    mail: ["確認メールを送信しています。"],
  },
  ko: { still: ["제출 중입니다.", "지원서를 전송 중입니다."], mail: ["이메일을 전송 중입니다."] },
  zh: {
    still: ["正在提交。", "提交中。", "正在提交您的申请。", "您的申请正在提交。"],
    mail: ["我们正在发送确认邮件。", "感谢您提交中国区的简历。"],
  },
  th: { still: ["กำลังส่งใบสมัคร"], mail: ["กำลังส่งอีเมลถึงคุณ"] },
};
