import { INDONESIAN } from "../../../src/guard/languages/indonesian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(INDONESIAN, {
  personal: [
    "date of birth: Tanggal lahir | Masukkan tanggal lahir Anda | Tempat, tanggal lahir | Tgl. lahir | Tanggal < Lahir",
    "year or month of birth: Tahun lahir | Bulan lahir",
    "password: Kata sandi | Ulangi kata sandi | Sandi Anda | Pertanyaan keamanan",
    "code sent to the person: Kode verifikasi | Kode konfirmasi | Kode keamanan | Kode OTP",
    "population number: NIK | Nomor NIK | Nomor Induk Kependudukan | Nomor KTP | No. KTP | Nomor Kartu Keluarga",
    "tax or social security number: NPWP | Nomor Pokok Wajib Pajak | Nomor BPJS",
    "bank account: Rekening bank | Nomor rekening | No. rekening | No rekening | Nama bank | Pemilik rekening",
    "bank card: Kartu kredit | Kartu debit | Nomor kartu | Pemegang kartu",
    "passport number: Nomor paspor | Nomer paspor | No. paspor | No paspor | Nomor < Paspor",
    "ID card number: Nomor kartu identitas",
    "driving licence number: Nomor SIM | No. SIM | No SIM | Nomor surat izin mengemudi",
    "residence permit number: Nomor izin tinggal | Nomor KITAS",
    "password or NIK with a possessive: Sandimu | Sandiku | Sandinya | NIK-mu | NIK-ku | NIK-nya",
    "document that proves who a person is: Nomor < Bukti identitas | Nomor < Dokumen identitas | Nomor < Tanda pengenal",
  ],
  ordinary: [
    "name: Nama lengkap | Nama depan | Nama belakang",
    "contact: Alamat email | Nomor telepon | Nomor HP | Alamat | Kode pos | Kota",
    "place of birth and nationality: Tempat lahir | Kewarganegaraan",
    "work: Gaji yang diharapkan | Tanggal mulai | Pengalaman kerja | Surat lamaran | Kata kunci",
    "a licence held: Apakah Anda memiliki SIM? | Apakah Anda memiliki paspor?",
  ],
  steps: [
    "next: Berikutnya | Langkah berikutnya | Halaman berikutnya | Selanjutnya | Lanjut | Lanjutkan | Ke langkah berikutnya",
    "save and go on: Simpan dan lanjutkan",
    "add: Tambah pengalaman | Tambahkan bahasa",
    "to a step or a page: Lanjut ke langkah 2 dari 3 | Bagian berikutnya",
    "add a part: Tambah pekerjaan lagi | Tambah pendidikan baru | Tambah keahlian",
  ],
  sends: [
    "send or apply, in other words: Daftar lowongan",
    "send the application: Kirim | Kirim lamaran | Kirimkan | Lamar sekarang | Lamar pekerjaan ini | Lamar | Lamar posisi ini | Lamar lowongan ini | Lamar kerja | Lamar langsung | Lamar di sini | Lamar dengan CV | Lamar melalui email | Lamar lewat email | Lamar via email | Lamar untuk posisi ini | Lamar ini | Ajukan lamaran",
    "finish: Selesai | Selesaikan",
  ],
  uploads: ["send a file: Kirim CV | Kirimkan berkas | Kirim surat"],
  persons: [
    "sign in or register: Masuk | Login | Daftar | Tambah akun | Lanjutkan dengan LinkedIn | Lanjutkan tanpa akun | Lanjutkan sebagai tamu",
    "confirm or agree: Konfirmasi dan lanjutkan | Setuju dan lanjutkan | Terima dan lanjutkan",
    "pay: Bayar | Lanjutkan ke pembayaran | Beli | Pesan | Tambah ke keranjang",
    "a file: Tambah berkas | Tambah file | Tambah dokumen | Tambah lampiran | Lampirkan | Tambah foto | Tambah gambar | Tambah CV | Tambah resume",
    "keep the posting: Tambah ke favorit",
    "go on with the application: Lanjutkan lamaran | Lanjut ke formulir | Lanjut ke pengiriman | Lanjut ke pengajuan",
  ],
});
