import type { LanguageWords } from "./shape.ts";

export const TURKISH: LanguageWords = {
  language: "Turkish",
  personal: [
    "doğum tarih*, doğum gün*, doğum yıl*, doğum ay*, doğdunuz, doğdun, =doğum",
    "şifre*, parolanız, parolanızı, =parola, güvenlik sorusu, gizli soru",
    "doğrulama kodu*, onay kodu*, güvenlik kodu*, tek kullanımlık*",
    "tc kimlik*, t c kimlik*, kimlik numara*, kimlik no, kimliğ* numara*, tc kimliğ*, tckn, vergi numara*, vergi no, vergi kimlik*, sgk numara*, sgk no, sosyal güvenlik*, =tc no",
    "pasaport no, ehliyet no, sürücü belgesi no",
    "banka hesab*, hesap numara*, hesap no, banka adı, banka bilgiler*, hesap sahib*, =banka",
    "kredi kart*, banka kart*, kart numara*, kart no, kart sahib*, son kullanma tarihi",
  ],
  documents:
    "pasaport*, nüfus cüzdan*, kimlik kart*, kimlik belge*, sürücü belge*, ehliyet*, ikamet izni*, oturum izni*, oturma izni*, seyahat belge*, kimliği kanıtlayan belge*, kimliği ispatlayan belge*, kimlik kanıt*",
  accounts: "hesap, hesab*, kart, kartın*",
  numbers: "numara*, seri no",
  endings: [
    "im, in, i, si, um, un, u, su, m, n, miz, niz, muz, nuz, imiz, iniz, umuz, unuz, lar, ler, lari, leri, lariniz, leriniz",
    "i, u, a, e, in, un, nin, nun, yi, yu, ya, ye, ni, nu, na, ne, da, de, dan, den, ta, te, tan, ten, nda, nde, ndan, nden, la, le, yla, yle",
  ],
  asking: "lütfen, giriniz, girin, yazınız, yazın, sizin, bir",
  next: "sonraki, ileri, devam, ilerle",
  addLast: "ekle, ekleyin",
  saves: "kaydet, kaydedin",
  before: "ve, bir",
  parts: "adım, adıma, sayfa, sayfaya, bölüm, et, edin",
  things: "deneyim, eğitim, dil, beceri, iş, başka, yeni",
  sends:
    "gönder, gönderin, başvur, başvurun, tamamla, bitir, başvuruyu ilet, başvurumu ilet, formu ilet, başvuru yap",
  refuses:
    "onayla*, giriş, oturum aç*, kayıt ol*, kaydol*, üye ol*, hesab*, hesap*, kabul, öde, ödeme*, satın al*, sipariş*, eki, ile, olmadan, misafir*, favori*, sepet*",
  files: "dosya*, belge*, fotoğraf*, resim*, görsel*, cv, özgeçmiş*, mektup*, mektub*",
  gives: "gönder, gönderin",
  applications: "başvuru*, form, formu, forma, gönderim*",
  and: "ve",
};
