import { MALAY } from "../../../src/guard/languages/malay.ts";
import { testLanguage } from "./cases.ts";

testLanguage(MALAY, {
  personal: [
    "date of birth: Tarikh lahir | Sila masukkan tarikh lahir anda | Tarikh < Lahir",
    "year or month of birth: Tahun lahir | Bulan lahir",
    "password: Kata laluan | Ulang kata laluan | Soalan keselamatan",
    "code sent to the person: Kod pengesahan | Kod keselamatan | Kod OTP",
    "identity card number: Kad pengenalan | Nombor kad pengenalan | No. kad | No kad pengenalan | Nombor IC | No. IC | No IC | MyKad",
    "tax or social security number: Nombor cukai pendapatan | No. cukai | No cukai | Nombor KWSP | Nombor PERKESO",
    "bank account: Akaun bank | Nombor akaun | No. akaun | No akaun | Nama bank | Pemegang akaun",
    "bank card: Kad kredit | Kad debit | Nombor kad | No. kad | Pemegang kad",
    "passport number: Nombor pasport | No. pasport | No pasport | Nombor < Pasport",
    "driving licence number: Nombor lesen memandu",
    "residence permit number: Nombor permit pemastautin | Nombor pas pekerjaan",
    "document that proves who a person is: Nombor < Dokumen pengenalan | Nombor < Bukti pengenalan | Nombor < Dokumen pengenalan diri",
  ],
  ordinary: [
    "name: Nama penuh | Nama pertama | Nama keluarga",
    "contact: Alamat e-mel | Nombor telefon | Alamat | Poskod | Bandar",
    "place of birth and nationality: Tempat lahir | Kewarganegaraan",
    "work: Gaji yang dijangka | Tarikh mula | Pengalaman kerja | Surat iringan",
    "a licence held: Adakah anda mempunyai lesen memandu?",
  ],
  steps: [
    "next: Seterusnya | Langkah seterusnya | Halaman seterusnya | Teruskan | Sambung | Teruskan ke langkah seterusnya | Ke langkah seterusnya",
    "save and go on: Simpan dan teruskan",
    "add: Tambah pengalaman",
    "to a step or a page: Teruskan ke langkah 2 daripada 3 | Bahagian seterusnya",
    "add a part: Tambah pekerjaan lagi | Tambah pendidikan | Tambah bahasa baharu | Tambah kemahiran",
  ],
  sends: [
    "send or apply, in other words: Serah permohonan",
    "send the application: Hantar | Hantar permohonan | Mohon | Mohon sekarang | Mohon jawatan ini",
    "finish: Selesai",
  ],
  uploads: ["send a file: Hantar fail | Hantar CV | Hantar surat"],
  persons: [
    "sign in or register: Log masuk | Daftar | Tambah akaun | Teruskan dengan LinkedIn | Teruskan tanpa akaun | Teruskan sebagai tetamu",
    "confirm or agree: Sahkan dan teruskan | Setuju dan teruskan | Terima dan teruskan",
    "pay: Bayar | Teruskan ke pembayaran | Beli | Pesan | Tambah ke troli",
    "a file: Tambah fail | Tambah dokumen | Tambah lampiran | Lampirkan | Tambah gambar | Tambah resume",
    "keep the posting: Tambah ke kegemaran",
    "go on with the application: Teruskan permohonan | Teruskan ke borang | Teruskan ke penghantaran",
  ],
});
