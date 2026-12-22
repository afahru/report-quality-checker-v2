# Report Quality Checker v2

Aplikasi web statis yang berjalan **lokal dan offline** untuk memeriksa kualitas draf laporan bug bounty **sebelum** Anda mengirimnya. Aplikasi ini memakai HTML, CSS, dan JavaScript biasa. Tidak ada proses build, dependensi, CDN, web font, tracker, atau analytics.

![Tampilan Report Quality Checker v2 dengan contoh SINTETIS yang gagal: verdict NOT READY dan daftar blocker](docs/screenshot.png)

Gambar di atas menampilkan contoh SINTETIS yang buruk: verdict **NOT READY** dengan 32 blocker. Tampilan untuk contoh SINTETIS yang baik (verdict **READY**) ada di [docs/screenshot-ready.png](docs/screenshot-ready.png).

## Apa ini, dan apa yang bukan

**Ini adalah:**

- Daftar periksa interaktif yang memaksa laporan Anda berisi fakta yang teramati, bukan dugaan.
- Pemeriksa heuristik untuk tujuh pertanyaan bukti, bahasa spekulatif (Inggris dan Indonesia), kecocokan severity dengan dampak, risiko duplikat, dan data sensitif yang belum diredaksi.
- Gerbang ekspor. Selama masih ada blocker, setiap file ekspor diberi label `DRAFT-NOT-READY`.

**Ini bukan:**

- Alat pengiriman. Aplikasi ini **tidak pernah** mengirim apa pun ke HackerOne, ke program bug bounty, ke target, atau ke server mana pun.
- Jaminan laporan diterima. Semua pemeriksaan bersifat heuristik.
- Pemindai kerentanan atau alat pengujian. Aplikasi ini tidak menghubungi target apa pun.

## Jaminan privasi dan offline

- **Tidak ada data yang keluar dari browser.** Halaman memakai Content Security Policy yang ketat:
  `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'` dan seterusnya, tanpa sumber eksternal.
- Kode tidak memakai `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, maupun Web Worker. Hal ini dibuktikan oleh tes otomatis di `tests/security.test.js`.
- **Tidak ada penyimpanan permanen.** Data hanya ada di memori tab. Data hilang saat halaman ditutup atau dimuat ulang. Tidak ada `localStorage`, `sessionStorage`, IndexedDB, atau cookie. Tombol **Hapus semua data** mengosongkan formulir seketika.
- **Ekspor hanyalah unduhan file lokal** yang dibuat di browser (Blob + tautan `download`).
- Temuan data sensitif selalu ditampilkan **tersamar** di UI. Di file ekspor, nilai tersebut diganti dengan `[REDACTED:jenis]`.

> **Gunakan hanya data sintetis atau yang sudah diredaksi.** Jangan pernah menempelkan secret, token, kredensial, atau data pelanggan/pengguna yang asli, termasuk ke alat lokal ini.

## Menjalankan secara lokal

Pilihan 1, tanpa server: unduh atau clone repo ini, lalu buka `index.html` langsung di browser (`file://`).

```bash
git clone https://github.com/afahru/report-quality-checker-v2.git
cd report-quality-checker-v2
# buka index.html di browser
```

Pilihan 2, server statis sederhana yang hanya mendengarkan di localhost:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
# buka http://127.0.0.1:8000/
```

Setelah file ada di komputer Anda, aplikasi tidak butuh koneksi internet.

## Cara pakai singkat

1. Klik **Muat contoh SINTETIS: baik (lulus)** atau **Muat contoh SINTETIS: buruk (gagal)** untuk melihat cara kerjanya. Bisa juga langsung mengisi formulir.
2. Isi **Judul** dan **Isi draf**.
3. Jawab ketujuh pertanyaan **Evidence gate**, lalu tandai masing-masing *Lulus* atau *Gagal*.
4. Perbaiki semua **bahasa spekulatif** yang terdeteksi.
5. Pilih **severity yang diklaim**, **siapa yang terdampak**, dan **jenis dampak** yang sudah terbukti.
6. Lengkapi **checklist risiko duplikat** dan tulis **pernyataan kebaruan**.
7. Hapus semua temuan **redaksi**.
8. Panel kanan menampilkan **READY** atau **NOT READY** beserta daftar blocker. Di layar kecil, panel ini menempel di bagian atas layar.
9. Ekspor ke `.md`, `.txt`, atau `.json`.

Panduan lengkap untuk setiap fitur, matriks severity, dan daftar istilah ada di **[MANUAL.md](MANUAL.md)**.

## Aturan ekspor

| Kondisi | Nama file | Header isi |
|---|---|---|
| Masih ada blocker | `DRAFT-NOT-READY_<judul>_<waktu UTC>.<ext>` | `# DRAFT-NOT-READY — JANGAN DIKIRIM / DO NOT SUBMIT` dan daftar blocker. JSON berisi `"status": "DRAFT-NOT-READY"` dan `"watermark"`. |
| Semua lulus | `READY_<judul>_<waktu UTC>.<ext>` | `STATUS: READY` (pada `.md` berupa komentar HTML). JSON berisi `"status": "READY"`. |

Status ekspor selalu dihitung ulang oleh modul inti dari isi laporan. Status itu tidak diambil dari tampilan UI. Karena itu, laporan yang masih punya blocker tidak mungkin diekspor sebagai READY.

## Menjalankan tes

Tes membutuhkan Node.js 20 atau lebih baru dan memakai test runner bawaan Node, tanpa dependensi.

```bash
node --test
# atau
npm test
```

Hasil saat rilis ini: **35 tes, 35 lulus, 0 gagal**. Tes mencakup:

- Evidence gate 7 pertanyaan: lulus dan gagal.
- Deteksi bahasa spekulatif Inggris dan Indonesia.
- Severity matcher: kasus cocok dan tidak cocok.
- Checklist duplikat yang memblokir.
- Pemindaian redaksi: temuan dan penyamaran.
- Ekspor: laporan yang diblokir menghasilkan DRAFT-NOT-READY, laporan yang lulus menghasilkan READY.
- Contoh sintetis: yang baik lulus, yang buruk gagal.
- Keamanan: `connect-src 'none'`, tidak ada API jaringan atau penyimpanan, tidak ada skrip/gaya inline, tidak ada URL eksternal.

## Struktur proyek

```
index.html            Halaman aplikasi (CSP ketat)
css/style.css         Gaya (tanpa font/aset eksternal)
js/core.js            Modul logika murni, dipakai bersama oleh browser dan tes Node
js/examples.js        Contoh SINTETIS (baik dan buruk)
js/app.js             UI: membaca formulir, menampilkan hasil, unduhan lokal
tests/                Tes Node (node:test)
docs/                 Screenshot
MANUAL.md             Panduan lengkap (Bahasa Indonesia)
```

## Keterbatasan

- Semua pemeriksaan bersifat **heuristik**. Ada kemungkinan *false positive* (mis. kata "could" dalam "could not reproduce") dan *false negative* (format secret yang tidak dikenali).
- Status **READY bukan jaminan** laporan diterima, dinilai valid, atau tidak duplikat. Keputusan ada di tangan program.
- Pemindai redaksi tidak mengenali semua jenis secret atau PII. Tetap periksa laporan secara manual.
- **Jangan pernah menempelkan secret asli atau data pelanggan.** Gunakan data sintetis atau yang sudah diredaksi.
- Tidak ada **pengiriman otomatis**. Anda sendiri yang menyalin laporan ke platform setelah meninjaunya.

## Lisensi

[MIT](LICENSE)
