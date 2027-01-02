import { AZERBAIJANI } from "../../../src/guard/languages/azerbaijani.ts";
import { testLanguage } from "./cases.ts";

testLanguage(AZERBAIJANI, {
  personal: [
    "date of birth: Doğum tarixi | Doğum tarixiniz (GG.AA.İİİİ) | Doğum günü | Doğulduğunuz tarix | Doğulduğun tarix | Nə vaxt doğulmusunuz? | Tarix < Doğum | Təvəllüd | Təvəllüdünüz | Anadan olduğunuz tarix | Anadan olma tarixi | Doğulduğu tarix | Doğulduğunuz gün, ay və il | Anadan olduğunuz gün | Nə vaxt doğulmusan? | Nə vaxt anadan olmusunuz? | Ad günü",
    "year or month of birth: Doğum ili | Doğum ayı | Doğulduğunuz il | Anadan olduğunuz il | Təvəllüd ili",
    "password: Şifrə | Şifrənizi təkrar daxil edin | Parol | Parolunuz | Parolun təkrarı | Təhlükəsizlik sualı | Gizli sual | Gizli söz | Gizli cavab | Təhlükəsizlik cavabı | Məxfi sual | Məxfi söz | Məxfi kod | Məxfi cavab",
    "code sent to the person: Təsdiq kodu | Doğrulama kodu | Təhlükəsizlik kodu | Birdəfəlik kod | Təsdiqləmə kodu | Bərpa kodu | Ehtiyat kodları | Aktivləşdirmə kodu | Giriş kodu | SMS kodu | SMS-dən gələn kod | Telefonunuza göndərilən kod | E-poçtunuza göndərilmiş kod",
    "identity or tax number: FİN | FİN kod | FİN-iniz | Fin nömrəsi | Şəxsiyyət vəsiqəsinin FİN-i | Şəxsi nömrə | Fərdi kod | Vergi nömrəsi | Fərdi identifikasiya nömrəsi | Şəxsi identifikasiya nömrəniz | İdentifikasiya kodu | Ş/V nömrəsi | ŞV-nin seriya və nömrəsi | Seriya nömrəsi | VÖEN | Vergi ödəyicisinin nömrəsi | Sosial sığorta nömrəsi",
    "bank account: Bank hesabı | Hesab nömrəsi | Bankın adı | Bank rekvizitləri | Hesab sahibi | Bank məlumatları | Bankın kodu | Bank kodu | SWIFT kodu | İBAN | Əmanət hesabı | Hesablaşma hesabı",
    "bank card: Kredit kartı | Debet kartı | Bank kartı | Kart nömrəsi | Kart sahibi | Kart məlumatları | Kartın bitmə tarixi | Kartın son istifadə tarixi | Kartın istifadə müddəti | Kartın etibarlılıq müddəti | Kartın üzərindəki ad | Kartın arxasındakı kod | Ödəniş kartı | Maaş kartı nömrəsi | PİN nömrəsi",
    "passport number: Pasport nömrəsi | Pasportun nömrəsi | Pasportun seriyası | Nömrə < Pasport",
    "ID card or licence number: Şəxsiyyət vəsiqəsinin nömrəsi | Vəsiqə nömrəsi | Vəsiqənin nömrəsi | Nömrə < Vəsiqə | Sürücülük vəsiqəsinin nömrəsi | Yaşayış icazəsinin nömrəsi | Müvəqqəti yaşama icazəsinin nömrəsi | Sığorta şəhadətnaməsinin nömrəsi | Şəxsiyyət vəsiqəsinin seriyası",
    "document that proves who a person is: Nömrə < Şəxsiyyəti təsdiq edən sənəd | Nömrə < Şəxsiyyətini təsdiq edən sənəd",
  ],
  ordinary: [
    "name: Ad | Soyad | Ata adı",
    "contact: Elektron poçt ünvanı | Telefon nömrəsi | Mobil telefon | Ünvan | Poçt indeksi | Şəhər",
    "place of birth and nationality: Doğulduğunuz yer | Anadan olduğunuz yer | Doğulduğu ölkə | Vətəndaşlıq",
    "work: Gözlənilən maaş | Başlama tarixi | İş təcrübəsi | Motivasiya məktubu | Vakansiya nömrəsi | Fin dili | Şəxsi məlumatlar | Poçt kodu | Ölkə kodu",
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
    "send the application: Göndər | Göndərin | Müraciət et | Müraciət edin | Təqdim et | Təqdim edin | Göndərmək | Müraciət etmək | Təqdim etmək | Müraciət | Dərhal müraciət | İndi müraciət | Sürətli müraciət",
    "finish: Tamamla | Tamamlayın | Bitir | Bitirin | Tamamlamaq | Bitirmək",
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
