import { AZERBAIJANI } from "../../../src/guard/languages/azerbaijani.ts";
import { testLanguage } from "./cases.ts";

testLanguage(AZERBAIJANI, {
  personal: [
    "date of birth: Doğum tarixi | Doğum tarixiniz (GG.AA.İİİİ) | Doğum günü | Doğulduğunuz tarix | Doğulduğun tarix | Nə vaxt doğulmusunuz? | Tarix < Doğum",
    "year or month of birth: Doğum ili | Doğum ayı",
    "password: Şifrə | Şifrənizi təkrar daxil edin | Parol | Parolunuz | Parolun təkrarı | Təhlükəsizlik sualı | Gizli sual",
    "code sent to the person: Təsdiq kodu | Doğrulama kodu | Təhlükəsizlik kodu | Birdəfəlik kod",
    "identity or tax number: FİN | FİN kod | VÖEN | Vergi ödəyicisinin nömrəsi | Sosial sığorta nömrəsi",
    "bank account: Bank hesabı | Hesab nömrəsi | Bankın adı | Bank rekvizitləri | Hesab sahibi",
    "bank card: Kredit kartı | Debet kartı | Bank kartı | Kart nömrəsi | Kart sahibi",
    "passport number: Pasport nömrəsi | Pasportun nömrəsi | Nömrə < Pasport",
    "ID card or licence number: Şəxsiyyət vəsiqəsinin nömrəsi | Sürücülük vəsiqəsinin nömrəsi | Yaşayış icazəsinin nömrəsi",
    "document that proves who a person is: Nömrə < Şəxsiyyəti təsdiq edən sənəd | Nömrə < Şəxsiyyətini təsdiq edən sənəd",
  ],
  ordinary: [
    "name: Ad | Soyad | Ata adı",
    "contact: Elektron poçt ünvanı | Telefon nömrəsi | Mobil telefon | Ünvan | Poçt indeksi | Şəhər",
    "place of birth and nationality: Doğulduğunuz yer | Vətəndaşlıq",
    "work: Gözlənilən maaş | Başlama tarixi | İş təcrübəsi | Motivasiya məktubu | Vakansiya nömrəsi",
    "a licence held: Sürücülük vəsiqəniz var? | Pasportunuz var?",
  ],
  steps: [
    "next: Növbəti | Növbəti addım | Davam et | Davam edin | İrəli",
    "save and go on: Yadda saxla və davam et | Yadda saxlayın və davam edin | Yadda saxla, sonra davam et",
    "add: İş təcrübəsi əlavə et | Təhsil əlavə edin",
    "to a step or a page: Növbəti addıma keç | Növbəti səhifə | Növbəti səhifəyə keçin | Növbəti bölmə | Növbəti bölməyə keç",
    "add a part: Təcrübə əlavə et | Yeni dil əlavə et | Bacarıq əlavə et | Başqa bir iş əlavə et",
  ],
  sends: [
    "send the application: Göndər | Göndərin | Müraciət et | Müraciət edin | Təqdim et | Təqdim edin",
    "finish: Tamamla | Tamamlayın | Bitir | Bitirin",
  ],
  uploads: [
    "send a file: Fayl göndər | CV göndərin | Məktub göndər",
    "hand in a file: CV təqdim et | CV təqdim edin",
  ],
  persons: [
    "sign in or register: Daxil ol | Giriş | Qeydiyyatdan keç | Hesab əlavə et | LinkedIn ilə davam et | Qeydiyyat olmadan davam et | Qonaq kimi davam et",
    "confirm or agree: Təsdiq et və davam et | Qəbul et və davam et | Razıyam, davam et",
    "pay: Ödə | Ödənişə keç | Sifariş et | Satın al | Səbətə əlavə et",
    "a file: Fayl əlavə et | Sənəd əlavə et | Şəkil əlavə et | Şəkli əlavə et | Foto əlavə et | CV əlavə et | Özgeçmiş əlavə et",
    "keep the posting: Sevimlilərə əlavə et",
    "go on with the application: Müraciətə davam et | Ərizəyə davam et | Forma, davam et | Formaya keç | Formanı göndərməyə davam et | Anketə davam et | Göndərişə davam et",
  ],
});
