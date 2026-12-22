# Manual Report Quality Checker v2

Panduan ini menjelaskan setiap fitur, aturan yang dipakai untuk menentukan **READY** atau **NOT READY**, dan cara menjalankan tes. Semua aturan di sini diimplementasikan di satu modul inti, `js/core.js`. Modul yang sama dipakai oleh UI browser dan oleh tes Node, sehingga perilaku UI dan tes selalu sama.

## Daftar isi

1. [Prinsip dasar](#1-prinsip-dasar)
2. [Privasi dan mode offline](#2-privasi-dan-mode-offline)
3. [Menjalankan aplikasi](#3-menjalankan-aplikasi)
4. [Tata letak layar](#4-tata-letak-layar)
5. [Langkah 0: Draf laporan](#5-langkah-0-draf-laporan)
6. [Langkah 1: Evidence gate 7 pertanyaan](#6-langkah-1-evidence-gate-7-pertanyaan)
7. [Langkah 2: Detektor bahasa spekulatif (EN + ID)](#7-langkah-2-detektor-bahasa-spekulatif-en--id)
8. [Langkah 3: Severity vs dampak](#8-langkah-3-severity-vs-dampak)
9. [Langkah 4: Checklist risiko duplikat](#9-langkah-4-checklist-risiko-duplikat)
10. [Langkah 5: Pemindaian redaksi](#10-langkah-5-pemindaian-redaksi)
11. [Langkah 6: Gerbang ekspor](#11-langkah-6-gerbang-ekspor)
12. [Contoh SINTETIS](#12-contoh-sintetis)
13. [Menghapus data](#13-menghapus-data)
14. [Menjalankan tes](#14-menjalankan-tes)
15. [Keterbatasan](#15-keterbatasan)

---

## 1. Prinsip dasar

- Laporan **READY** hanya jika **tidak ada satu pun blocker** di semua bagian.
- Blocker selalu terlihat di panel kanan (atau di panel atas pada layar kecil). Setiap blocker berupa tautan ke bagian yang perlu diperbaiki.
- Verdict diperbarui otomatis setiap kali Anda mengetik atau mengubah pilihan.
- Aplikasi tidak pernah mengirim laporan. Anda sendiri yang menyalin hasilnya ke platform bug bounty setelah meninjaunya.

## 2. Privasi dan mode offline

| Jaminan | Cara penegakan |
|---|---|
| Tidak ada koneksi jaringan | CSP meta `connect-src 'none'`, `default-src 'self'`, tanpa sumber eksternal. Tes memastikan tidak ada `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, atau `import()` di kode aplikasi. |
| Tidak ada skrip/aset dari luar | Semua file (`css/`, `js/`) lokal. Tidak ada CDN, web font, tracker, atau analytics. Tes memastikan tidak ada URL eksternal di `src`/`href`. |
| Tidak ada penyimpanan permanen | State hanya di memori. Tidak ada `localStorage`, `sessionStorage`, IndexedDB, atau cookie (diperiksa oleh tes). Memuat ulang halaman menghapus semua isian. |
| Tidak ada pengiriman formulir | Tidak ada elemen `<form>` dan CSP berisi `form-action 'none'`. |
| Secret tidak ditampilkan ulang | Temuan redaksi selalu tersamar. Cuplikan konteks bahasa spekulatif diambil dari teks yang sudah disamarkan. File ekspor mengganti secret dengan `[REDACTED:jenis]`. |

**Peringatan:** gunakan hanya data **sintetis** atau yang **sudah diredaksi**. Jangan menempelkan token, password, cookie, atau data pelanggan/pengguna yang asli, meskipun aplikasi ini bekerja offline.

## 3. Menjalankan aplikasi

- **Tanpa server:** buka `index.html` langsung di browser modern (Chrome, Edge, Firefox, Safari versi terbaru).
- **Dengan server statis lokal:**

  ```bash
  python3 -m http.server 8000 --bind 127.0.0.1
  ```

  Lalu buka `http://127.0.0.1:8000/`.

Tidak perlu `npm install` karena tidak ada dependensi.

## 4. Tata letak layar

- **Banner kuning** di atas berisi pengingat privasi.
- **Bilah tombol** berisi tombol untuk memuat contoh SINTETIS baik atau buruk, dan tombol **Hapus semua data**.
- **Kolom kiri** berisi enam bagian pemeriksaan (0 sampai 6).
- **Panel verdict** (kanan, menempel saat digulir) berisi:
  - Status **READY** (hijau) atau **NOT READY** (merah) dan jumlah blocker.
  - Ringkasan per bagian dengan label `OK` atau `X`.
  - Daftar blocker bernomor. Klik salah satunya untuk melompat ke bagian terkait.

Semua kontrol bisa dipakai dengan keyboard (Tab, Shift+Tab, Spasi, Enter, tombol panah untuk radio button) dan punya indikator fokus berwarna kuning. Tautan **Lewati ke konten utama** muncul saat pertama kali menekan Tab.

## 5. Langkah 0: Draf laporan

| Field | Aturan blocker |
|---|---|
| Judul laporan | Wajib, minimal 10 karakter. |
| Isi draf | Wajib, minimal 80 karakter. |

Judul, isi draf, ketujuh jawaban evidence gate, dan pernyataan kebaruan **semuanya dipindai** oleh detektor bahasa spekulatif dan pemindai redaksi.

## 6. Langkah 1: Evidence gate 7 pertanyaan

Ada tepat tujuh pertanyaan:

1. Apa aset/endpoint in-scope yang tepat (host, path, parameter)?
2. Apa prasyarat penyerang (peran, akun, konfigurasi) yang dibutuhkan?
3. Apa langkah reproduksi yang tepat dan dapat diulang?
4. Apa hasil yang teramati dibandingkan hasil yang diharapkan?
5. Dampak apa yang benar-benar didemonstrasikan (bukan teori)?
6. Artefak bukti apa yang dilampirkan, lengkap dengan timestamp/konteks?
7. Apakah scope/aturan program sudah dicek dan tidak ada pengujian out-of-scope atau merusak?

Cara mengisi:

1. Tulis jawaban/catatan bukti di kotak teks. Setiap pertanyaan punya petunjuk contoh.
2. Pilih status **Lulus**, **Gagal**, atau **Belum dinilai**.

Sebuah pertanyaan **lulus** hanya jika kedua syarat ini terpenuhi:

- Jawaban minimal **20 karakter** dan bukan placeholder. Contoh placeholder: `N/A`, `TODO`, `TBD`, `-`, `?`, `belum`, `tidak tahu`, `see above`, `lihat di atas`.
- Status dipilih **Lulus**.

Jawaban kosong, terlalu pendek, berupa placeholder, status *Belum dinilai*, atau status *Gagal* masing-masing menjadi **blocker**. Kartu pertanyaan diberi garis hijau jika lulus dan merah jika belum lulus, beserta alasannya.

## 7. Langkah 2: Detektor bahasa spekulatif (EN + ID)

**Aturan:** setiap kemunculan istilah spekulatif adalah **blocker**. Laporan yang baik hanya memuat fakta yang Anda amati dan buktikan. Klaim yang belum terbukti harus diuji dulu atau dihapus. Tidak ada mekanisme "abaikan", jadi istilah tersebut harus ditulis ulang.

Pencocokan bersifat:

- Tidak peka huruf besar/kecil.
- Hanya kata utuh. Contohnya, `mungkin` tidak cocok di dalam `memungkinkan`.
- Mengutamakan frasa terpanjang. Contohnya, `kemungkinan besar` dihitung sebagai satu istilah.
- Toleran terhadap spasi ganda atau baris baru di dalam frasa.

**Istilah bahasa Inggris:**
`maybe`, `perhaps`, `possibly`, `possible`, `probably`, `probable`, `likely`, `unlikely`, `might`, `could`, `could potentially`, `may be`, `may allow`, `may lead`, `may result`, `may expose`, `would allow`, `would be able to`, `should be able to`, `in theory`, `theoretically`, `theoretical`, `potential`, `potentially`, `presumably`, `supposedly`, `hypothetically`, `it seems`, `seems to`, `seems like`, `appears to`, `i think`, `i believe`, `i assume`, `assuming`, `i guess`

**Istilah bahasa Indonesia:**
`mungkin`, `dimungkinkan`, `kemungkinan`, `kemungkinan besar`, `bisa saja`, `dapat saja`, `bisa jadi`, `diduga`, `diperkirakan`, `berpotensi`, `potensi`, `potensial`, `seharusnya`, `semestinya`, `mestinya`, `secara teori`, `secara teoritis`, `secara teoretis`, `teorinya`, `kayaknya`, `sepertinya`, `tampaknya`, `kelihatannya`, `barangkali`, `agaknya`, `kira-kira`, `asumsinya`, `saya rasa`, `saya pikir`, `saya kira`

Hasil ditampilkan dalam tabel dengan kolom **Istilah**, **Bahasa**, **Jumlah**, dan **Konteks**. Kolom konteks berisi hingga lima cuplikan per istilah, dengan istilah ditandai «seperti ini» dan nama field tempat istilah itu ditemukan.

**Contoh penulisan ulang:**

| Spekulatif | Fakta teramati |
|---|---|
| *This could potentially lead to account takeover.* | *Using account A, I changed the email of account B and logged in as B (evidence-03.png).* |
| *Seharusnya server menolak request ini.* | *Hasil yang diharapkan: HTTP 403. Hasil teramati: HTTP 200 dengan data akun B.* |
| *Mungkin semua pengguna terdampak.* | Hapus kalimatnya, atau buktikan dengan akun uji tambahan lalu tulis hasilnya. |

**Catatan istilah "should":** kata `should` sendirian tidak diblokir (misalnya "Expected: the server should return 403"). Frasa `should be able to` tetap diblokir. Kata `seharusnya` dalam bahasa Indonesia selalu diblokir. Tulis bagian hasil yang diharapkan dengan bentuk seperti "Hasil yang diharapkan: …".

## 8. Langkah 3: Severity vs dampak

Pilih tiga hal:

1. **Severity yang diklaim:** None, Low, Medium, High, atau Critical.
2. **Siapa yang terdampak (terbukti):** hanya diri sendiri, satu pengguna lain, banyak pengguna, admin/akun berhak tinggi, atau seluruh sistem/server.
3. **Jenis dampak (terbukti):** tidak ada dampak keamanan, kebocoran info non-sensitif, kebocoran data sensitif, modifikasi data/aksi tanpa otorisasi, account takeover, atau RCE/kompromi server.

Aplikasi lalu menampilkan **rentang severity yang dapat dipertahankan** berdasarkan matriks di bawah.

- Klaim di dalam rentang dianggap **cocok**.
- Klaim di atas rentang (**overclaim**, misalnya Critical padahal hanya berdampak ke akun sendiri) adalah **blocker**.
- Klaim di bawah rentang (**underclaim**) juga **blocker**. Severity harus konsisten dengan dampak yang Anda buktikan, ke atas maupun ke bawah.
- Jika salah satu dari ketiga pilihan belum diisi, itu juga blocker.

**Matriks severity** (baris = jenis dampak, kolom = siapa yang terdampak):

| Jenis dampak \ Terdampak | Hanya diri sendiri (akun penyerang) | Satu pengguna lain | Banyak pengguna | Admin / akun berhak tinggi | Seluruh sistem / server |
|---|---|---|---|---|---|
| Tidak ada dampak keamanan | None | None | None | None | None |
| Kebocoran info non-sensitif (versi, path, metadata) | None | None–Low | Low | Low–Medium | Low–Medium |
| Kebocoran data sensitif (PII, data privat, token) | None | Low–Medium | Medium–High | Medium–High | High–Critical |
| Modifikasi data / aksi tanpa otorisasi | None | Low–Medium | Medium–High | High | High–Critical |
| Pengambilalihan akun (account takeover) | None | Medium–High | High–Critical | High–Critical | Critical |
| Eksekusi kode jarak jauh (RCE) / kompromi server | None–Low | Medium–High | High–Critical | Critical | Critical |

Matriks yang sama juga bisa dilihat di aplikasi melalui **"Lihat matriks severity yang dipakai"**. Tabel di aplikasi dibuat langsung dari `SEVERITY_MATRIX` di `js/core.js`. Matriks ini adalah panduan umum. Setiap program bisa memakai taksonomi atau CVSS sendiri, jadi selalu cocokkan juga dengan kebijakan program.

## 9. Langkah 4: Checklist risiko duplikat

Semua butir berikut **wajib dicentang**:

1. Sudah mencari laporan yang di-disclose (mis. Hacktivity) dan known issues/changelog program.
2. Sudah membedakan root cause vs gejala: ini bukan gejala lain dari root cause yang sudah dilaporkan.
3. Sudah memeriksa laporan pada aset/endpoint/parameter yang sama.
4. Ini bukan varian dari bug yang sudah diketahui (atau perbedaannya dijelaskan di pernyataan kebaruan).
5. Kebijakan duplikat program sudah dibaca dan dipahami.

Isi juga dua field berikut:

- **Penilaian risiko duplikat:** *Rendah*, *Sedang*, atau *Tinggi*. Belum dipilih menjadi blocker. *Tinggi* juga menjadi blocker, karena laporan perlu diselidiki dulu.
- **Pernyataan kebaruan:** minimal **40 karakter**. Jelaskan mengapa laporan ini bukan duplikat.

## 10. Langkah 5: Pemindaian redaksi

Pemindai mencari pola data sensitif berikut. Jenis yang diprioritaskan lebih dulu menang jika dua pola tumpang tindih.

| Jenis | Contoh pola (sintetis) |
|---|---|
| Private key | Blok `-----BEGIN … PRIVATE KEY-----` |
| Kredensial di URL | `https://user:pass@host` |
| JWT | `eyJ….eyJ….…` (tiga segmen base64url) |
| Bearer token | `Bearer <token ≥12 karakter>` |
| Basic auth | `Authorization: Basic <base64>` |
| AWS access key ID | `AKIA…`/`ASIA…` + 16 karakter |
| API key/token layanan | Prefix token GitHub, Slack, Stripe, Google API key, GitLab |
| Header Cookie | `Cookie:` / `Set-Cookie:` dengan nilai ≥6 karakter |
| Session ID | `sessionid=`, `PHPSESSID=`, `JSESSIONID=`, `sid=` dan sejenisnya |
| Password/secret/API key | `password=`, `secret:`, `api_key=`, `token=`, `client_secret=`, `kata sandi:` dan sejenisnya |
| Alamat email | `nama@domain.tld` |
| Nomor kartu pembayaran | 13–19 digit yang lolos cek Luhn |
| Nomor identitas | 16 digit (mis. NIK) |
| Nomor telepon | Format internasional `+62 …` atau lokal `08xx-xxxx-xxxx` |

**Placeholder yang diizinkan** (tidak dianggap temuan): `[REDACTED]`, `<redacted>`, `{{token}}`, `***`, `xxx`, `REDACTED`, `null`, `true`/`false`, `example`, `changeme`. Contoh: `Authorization: Bearer [REDACTED]` aman.

**Penyamaran:** temuan ditampilkan sebagai, misalnya, `eyJh…[82 karakter disamarkan]`, `AKIA…[20 karakter disamarkan]`, atau `v***@e***.test`. Nilai lengkapnya tidak pernah ditampilkan ulang di UI maupun di file ekspor.

Setiap jenis temuan menjadi **blocker** sampai dihapus dari teks atau diganti dengan placeholder.

## 11. Langkah 6: Gerbang ekspor

Tombol **Ekspor .md**, **Ekspor .txt**, dan **Ekspor .json** membuat unduhan file lokal. Tidak ada yang diunggah ke mana pun. **Pratinjau ekspor .md** menampilkan isi file sebelum diunduh.

| Verdict | Label tombol | Nama file | Header isi |
|---|---|---|---|
| NOT READY | `Ekspor DRAFT-NOT-READY .md` (garis putus-putus merah) | `DRAFT-NOT-READY_<slug-judul>_<YYYYMMDD-HHMMZ>.<ext>` | `.md`: `# DRAFT-NOT-READY — JANGAN DIKIRIM / DO NOT SUBMIT`, lalu daftar blocker. Watermark diulang di akhir file.<br>`.txt`: `STATUS: DRAFT-NOT-READY — …`<br>`.json`: `"status": "DRAFT-NOT-READY"`, `"watermark"`, `"blockers"` |
| READY | `Ekspor READY .md` (hijau) | `READY_<slug-judul>_<YYYYMMDD-HHMMZ>.<ext>` | `.md`: komentar `<!-- STATUS: READY … -->`<br>`.txt`: `STATUS: READY`<br>`.json`: `"status": "READY"` |

Aturan penting:

- Status ekspor **dihitung ulang** oleh `buildExport()` di modul inti dari isi laporan. Status tidak diambil dari UI. Tidak ada cara untuk mendapatkan ekspor READY selama masih ada blocker.
- Di semua ekspor, nilai yang terdeteksi sebagai secret/PII diganti dengan `[REDACTED:jenis]`.
- Ekspor DRAFT juga mencantumkan daftar istilah spekulatif dan temuan redaksi yang tersamar, agar Anda bisa memperbaikinya.
- Isi ekspor berisi judul, severity dan rentangnya, dampak, isi draf, jawaban ketujuh pertanyaan beserta statusnya, checklist duplikat, risiko duplikat, dan pernyataan kebaruan.

## 12. Contoh SINTETIS

Semua data contoh **palsu**. Domain yang dipakai adalah `*.example.test`. AWS key yang dipakai adalah contoh resmi dari dokumentasi AWS (`AKIAIOSFODNN7EXAMPLE`). JWT dan password dibuat-buat.

- **Muat contoh SINTETIS: baik (lulus).** Laporan IDOR pada `GET https://api.example.test/v2/invoices/{id}`. Ketujuh pertanyaan lulus, tidak ada bahasa spekulatif, severity Medium untuk kebocoran data sensitif satu pengguna (rentang Low–Medium), checklist duplikat lengkap, tidak ada temuan redaksi. Hasil: **READY**.
- **Muat contoh SINTETIS: buruk (gagal).** Klaim Critical untuk account takeover yang hanya berdampak ke akun sendiri. Berisi bahasa spekulatif Inggris dan Indonesia, JWT, cookie sesi, AWS key, password, email, dan nomor telepon. Gate dan checklist duplikat juga tidak lengkap. Hasil: **NOT READY** dengan 32 blocker.

Jika formulir sudah berisi data, aplikasi meminta konfirmasi sebelum menimpanya dengan contoh.

## 13. Menghapus data

- **Hapus semua data** mengosongkan semua field di memori. Konfirmasi diminta jika formulir tidak kosong.
- Menutup atau memuat ulang tab juga menghapus semua data, karena tidak ada yang disimpan.
- File yang sudah Anda ekspor ada di folder unduhan komputer Anda. Hapus sendiri file tersebut jika tidak diperlukan lagi.

## 14. Menjalankan tes

Tes membutuhkan Node.js 20 atau lebih baru, tanpa dependensi.

```bash
node --test
# atau
npm test
```

File tes:

- `tests/core.test.js`: evidence gate (lulus/gagal), bahasa spekulatif Inggris dan Indonesia, severity matcher (cocok, overclaim, underclaim), checklist duplikat, pemindaian redaksi (temuan, penyamaran, placeholder), gerbang ekspor (DRAFT-NOT-READY vs READY untuk md/txt/json, status yang tidak bisa dipalsukan, secret disamarkan di file), dan contoh sintetis (yang baik lulus, yang buruk gagal).
- `tests/security.test.js`: CSP (`connect-src 'none'`, `default-src 'self'`, tanpa sumber eksternal atau `unsafe-*`), tidak ada skrip/gaya inline atau event handler inline, tidak ada API jaringan/penyimpanan/kode dinamis di file aplikasi, semua URL di kode memakai domain contoh, dan uji runtime yang memastikan `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource` tidak pernah dipanggil.

Nilai uji untuk pola token layanan (GitHub, Stripe, private key) dirakit saat runtime dari potongan string. Dengan begitu, file tes tidak terlihat seperti berisi kredensial asli.

## 15. Keterbatasan

- **Heuristik, bukan jaminan.** READY berarti lulus pemeriksaan lokal ini. READY tidak berarti laporan akan diterima, dinilai valid, atau tidak duplikat.
- **False positive:** misalnya `could` dalam "could not reproduce", atau angka 16 digit yang bukan NIK. Tulis ulang kalimatnya atau ganti angkanya dengan placeholder.
- **False negative:** format secret atau PII yang tidak dikenali tidak akan terdeteksi. Tetap tinjau laporan secara manual.
- **Matriks severity bersifat umum.** Program bisa memakai CVSS atau aturan sendiri.
- **Jangan pernah menempelkan secret asli atau data pelanggan/pengguna**, termasuk ke alat lokal ini.
- **Tidak ada pengiriman otomatis.** Aplikasi tidak menghubungi HackerOne, program, maupun target. Anda yang memutuskan kapan dan bagaimana laporan dikirim.
