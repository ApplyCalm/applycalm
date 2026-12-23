import type { LanguageWords } from "./shape.ts";

export const TURKISH: LanguageWords = {
  language: "Turkish",
  personal: [
    "doğum tarih*, doğum gün*, doğum yıl*, doğum ay*, doğdunuz, doğdun, =doğum",
    "şifre*, parolanız, parolanızı, =parola, güvenlik sorusu, gizli soru",
    "doğrulama kodu*, onay kodu*, güvenlik kodu*, tek kullanımlık*",
    "tc kimlik*, t c kimlik*, kimlik numara*, kimlik no, tckn, vergi numara*, vergi no, vergi kimlik*, sgk numara*, sgk no, sosyal güvenlik*, =tc no",
    "pasaport no, ehliyet no, sürücü belgesi no",
    "banka hesab*, hesap numara*, hesap no, banka adı, banka bilgiler*, hesap sahib*, =banka",
    "kredi kart*, banka kart*, kart numara*, kart no, kart sahib*, son kullanma tarihi",
  ],
  documents:
    "pasaport*, nüfus cüzdan*, kimlik kart*, kimlik belge*, sürücü belge*, ehliyet*, ikamet izni*, oturum izni*, oturma izni*, seyahat belge*",
  accounts: "hesap, hesab*, kart, kartın*",
  numbers: "numara*, seri no",
  parts: "gün, ay, yıl, tarih, numara, gg, aa, yyyy, geçerlilik tarihi",
  asking: "lütfen, giriniz, girin, yazınız, yazın, sizin, bir",
  answering: "seçiniz, seçin, seç, yanıtınız, cevabınız, zorunlu, isteğe bağlı",
  next: "sonraki, ileri, devam, ilerle",
  addLast: "ekle, ekleyin",
  before: "kaydet, kaydedin, ve, bir",
  sends: "gönder, gönderin, başvur, başvurun, tamamla, bitir",
  refuses:
    "onayla*, giriş, oturum aç*, kayıt ol*, kaydol*, üye ol*, hesab*, hesap*, kabul, öde, ödeme*, satın al*, sipariş*, dosya*, belge*, eki, fotoğraf*, resim*, görsel*, cv, özgeçmiş*, ile, olmadan, misafir*, favori*, sepet*",
  and: "ve",
};
