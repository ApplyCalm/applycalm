import { TURKISH } from "../../../src/guard/languages/turkish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(TURKISH, {
  personal: [
    "date of birth: Doğum tarihi | DOĞUM TARİHİ | Doğum tarihiniz (GG.AA.YYYY) | Doğum günü | Ne zaman doğdunuz? | Ne zaman doğdun? | Tarih < Doğum",
    "year or month of birth: Doğum yılı | Doğum ayı",
    "password: Şifre | Şifrenizi tekrar girin | Parola | Parolanız | Parolanızı girin | Güvenlik sorusu | Gizli soru",
    "code sent to the person: Doğrulama kodu | Onay kodu | Güvenlik kodu | Tek kullanımlık şifre",
    "Turkish identity number: T.C. Kimlik No | TC Kimlik Numarası | TC kimlik numaranız | TCKN | TC No | Kimlik numarası | Kimlik No",
    "tax or social security number: Vergi numarası | Vergi no | Vergi kimlik numarası | SGK numarası | SGK no | Sosyal güvenlik numarası",
    "bank account: Banka hesabı | Hesap numarası | Hesap no | Banka adı | Banka bilgileri | Hesap sahibi | Banka",
    "bank card: Kredi kartı | Banka kartı | Kart numarası | Kart no | Kart sahibi | Son kullanma tarihi",
    "passport number: Pasaport numarası | Pasaport no | Numara < Pasaport",
    "ID card number: Nüfus cüzdanı seri no | Kimlik kartı numarası | Kimlik belgesi numarası",
    "driving licence number: Sürücü belgesi numarası | Sürücü belgesi no | Ehliyet numarası | Ehliyet no",
    "residence permit number: İkamet izni numarası | Oturum izni numarası | Oturma izni numarası | Seyahat belgesi numarası",
    "number with a possessive: Kimliğinizin numarası | TC kimliğiniz",
    "document that proves who a person is: Numara < Kimliği kanıtlayan belge | Numara < Kimliği ispatlayan belge | Numara < Kimlik kanıt",
  ],
  ordinary: [
    "name: Ad | Soyad | Ad Soyad",
    "contact: E-posta adresi | Telefon numarası | Cep telefonu | Adres | Posta kodu | Şehir",
    "place of birth and nationality: Doğum yeri | Uyruk",
    "work: Maaş beklentisi | Başlangıç tarihi | İhbar süresi | Deneyim yılı | Ön yazı | Referans numarası",
    "a licence held: B sınıfı ehliyetiniz var mı? | Çalışma izniniz var mı?",
  ],
  steps: [
    "next: Sonraki | Sonraki adım | Bir sonraki adım | İleri | Devam | Devam et | DEVAM ET | İlerle",
    "save and go on: Kaydet ve devam et | Kaydedin ve devam edin",
    "add: Deneyim ekle | Eğitim ekleyin",
    "to a step or a page: Sonraki adıma ilerle | Sonraki sayfa | Sonraki sayfaya ilerle | Sonraki bölüm",
    "add a part: Yeni dil ekle | Başka bir iş ekle | Beceri ekle",
  ],
  sends: [
    "send or apply, in other words: Başvuruyu ilet | Başvurumu ilet | Formu ilet | Başvuru yap",
    "send the application: Gönder | Başvuruyu gönder | Gönderin | Başvur | Hemen başvur | Başvurun",
    "finish: Tamamla | Başvuruyu tamamla | Bitir",
  ],
  uploads: ["send a file: Dosya gönder | CV gönderin | Mektup gönder | Mektubu gönder"],
  persons: [
    "sign in or register: Giriş yap | Oturum aç | Kayıt ol | Kaydol | Üye ol | Hesabınızı ekleyin | Hesap ekle | LinkedIn ile devam et | Devam et, üye olmadan | Misafir olarak devam et",
    "confirm or agree: Onayla ve devam et | Kabul et ve devam et",
    "pay: Öde | Ödemeye devam et | Satın al | Sipariş ver | Sepete ekle",
    "a file: Dosya ekle | Belge ekle | E-posta eki ekle | Fotoğraf ekle | Resim ekle | Görsel ekle | CV ekle | Özgeçmiş ekle",
    "keep the posting: Favorilere ekle",
    "go on with the application: Başvuruya devam et | Form ile ilerle | Formu doldurmaya devam et | Forma ilerle | Gönderime devam et",
  ],
});
