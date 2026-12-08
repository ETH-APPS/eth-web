# Rencana fitur glosarium

**Revisi kebutuhan 8 Desember 2026: artikel tujuan menjadi opsional.**
Perubahan kali ini hanya dokumentasi. API dan CMS versi artikel wajib sudah
diimplementasikan serta direview lokal; lihat riwayat [API](01-api-plan.md#hasil-implementasi-dan-handoff-api)
dan [CMS](02-cms-plan.md#hasil-implementasi-dan-handoff-cms). Dukungan keyword tanpa
artikel di bawah **belum diimplementasikan atau diuji**. Status deployment tidak
diperiksa ulang dalam revisi dokumen ini. Web publik masih menunggu integrasi.

## Tujuan dan keputusan produk

Tim konten mengisi **keyword/istilah yang tampil**. **Artikel tujuan opsional**:
editor boleh menyimpan keyword dahulu sebagai placeholder editorial, lalu
menautkannya ke satu artikel terbit setelah tersedia. Banyak keyword boleh
menuju artikel yang sama; satu keyword mempunyai paling banyak satu tujuan.
Keyword dengan artikel membuka `/artikel/{slug}`. Keyword tanpa artikel tampil
sebagai teks biasa tanpa tautan pada web setelah glosarium diaktifkan. Ini
keyword nyata dari CMS, bukan lorem ipsum atau data rekaan. Tidak ada halaman
definisi/detail glosarium, isi HTML istilah, atau tautan otomatis di body artikel
pada tahap ini.

Referensi UI pengguna adalah daftar istilah A–Z dengan pencarian, kelompok huruf,
dan kontrol “View more”. Source [halaman glosarium](<../../apps/web/app/pages/(marketing)/glossary/index.vue>)
sudah mempunyai bentuk itu, tetapi [datanya](../../apps/web/app/composables/useGlossaryData.ts)
masih placeholder dan [middleware](../../apps/web/app/middleware/glossary-unavailable.ts)
memaksa seluruh route glosarium menjadi 404. Model/API dan menu CMS versi artikel
wajib sudah tersedia; keduanya perlu disesuaikan dengan kontrak nullable baru.
[Dokumen SEO](../seo/progress.md) meminta konten final sebelum
route diaktifkan dan diiklankan dalam sitemap.

Karena keyword adalah entitas yang dikelola terpisah dan relasinya banyak-ke-satu
terhadap artikel, gunakan tabel `GlossaryEntry` existing. Jangan menyalahgunakan kategori,
tag, judul artikel, atau daftar statis web sebagai tempat penyimpanan. Simpan
`articleId` nullable, bukan URL. Tidak perlu kolom `isPlaceholder`, status publish,
atau tabel baru untuk menandai ketiadaan tujuan. Slug artikel terbit sudah immutable menurut
[kontrak API artikel](../../apps/api/README.md#manajemen-artikel-dan-draft).

## Urutan pekerjaan dan batas tiap project

1. [API dan database](01-api-plan.md): migration baru untuk melonggarkan NOT NULL,
   kontrak request/response nullable, query publik, proteksi relasi, dan tes HTTP.
2. [CMS](02-cms-plan.md): sesuaikan form/daftar existing untuk simpan tanpa
   artikel, memilih artikel kemudian, dan melepas tujuan; verifikasi BFF/browser.
3. [Web publik](03-web-plan.md): ganti data rekaan dengan API, render keyword
   nullable sebagai teks atau link, lalu verifikasi filter, SSR/SEO/UI.
4. Uji terpadu di staging dengan data nonproduction: simpan keyword tanpa artikel,
   pasang artikel terbit, lepas kembali, periksa pencarian/huruf dan proteksi hapus.
   Ini gerbang penerimaan rilis, bukan bagian dari penulisan rencana.

API harus tersedia sebelum CMS/web yang memakainya. CMS dan web boleh memakai
source API lokal atau fixture terisolasi untuk pengembangan, tetapi klaim
integrasi harus dibuktikan lagi dengan API dan database nyata di staging.
Pekerjaan rutin di `dev`; promosi melalui PR `dev` → `staging` → `main`, dengan
review, approval, dan merge oleh pengguna. Jangan push langsung atau merge ke
branch rilis. Ikuti [AGENTS.md](../../AGENTS.md) dan
[status deployment](../../deploy/README.md); source yang sama tidak menjamin
SHA image runtime sama.

## Kontrak dan kasus lintas project

- BE menyediakan seluruh entri publik sebagai array datar `GET /glossary`,
  bukan respons per huruf. FE mengelompokkan A–Z lalu `#`, mencari keyword
  pada seluruh data, serta menggabungkan pencarian dengan halaman huruf.
  Pencarian hanya menampilkan kelompok yang punya hasil; huruf tanpa hasil
  menjadi redup/nonaktif. Klik huruf membuka halaman huruf, sedangkan “View more”
  membuka tambahan keyword pada kelompok existing. Lihat [interaksi web](03-web-plan.md#pengelompokan-pencarian-dan-pilihan-huruf).
- Keyword disimpan sebagai teks biasa, unik setelah normalisasi. Huruf A–Z atau
  `#` diturunkan dari keyword; tidak ada kolom atau input huruf terpisah.
- Keyword tanpa artikel disimpan dengan `articleId: null` dan dikirim sebagai
  `article: null`. Entri itu ikut daftar publik/CMS, grup huruf, pencarian,
  hitungan, dan “View more”; pada web tidak dapat diklik.
- Jika artikel dipilih, hanya `publishedAt <= sekarang` yang valid. Draft dan
  artikel terjadwal tetap ditolak. Entri yang masih berelasi ke target belum
  tayang tetap disaring BE dari publik, bukan diubah menjadi placeholder diam-diam.
  Perubahan draft revisi belum mengubah tautan ke artikel live.
- Saat judul artikel berubah, label keyword tetap milik entri glosarium; tujuan
  tetap memakai slug artikel yang sama. Mengubah tujuan hanya mengubah relasi
  entri, bukan artikel.
- Artikel yang masih direferensikan tidak boleh dihapus. CMS perlu menampilkan
  pesan agar editor melepas tujuan (`articleId: null`), memindahkan tujuan, atau
  menghapus entri lebih dahulu. Delete artikel tidak otomatis menghapus keyword
  atau mengubah relasinya menjadi null; FK tetap `Restrict`.
- Daftar glosarium kosong tidak memakai istilah rekaan. API sukses mengembalikan
  daftar kosong; web menampilkan empty state. Error upstream tetap error.
- Route detail placeholder `/glossary/:letter/:slug` tetap 404; semua tautan
  keyword yang memiliki artikel harus menuju `/artikel/:slug`. Keyword tanpa
  artikel tidak memakai `href="#"`, URL kosong, tombol palsu, atau detail rekaan.

## Urutan kompatibilitas revisi opsional

API dan CMS versi awal mengasumsikan artikel selalu ada. Karena itu, hasil
review/tes versi 7 Desember tidak membuktikan kesiapan kontrak nullable.
Kerjakan API/migration terlebih dahulu, lalu CMS yang bisa membaca `article: null`,
baru integrasi web. Cocokkan semua consumer sebelum editor mulai membuat
placeholder di environment rilis; refresh tab CMS lama setelah rilis baru.
Migration melonggarkan kolom dan mempertahankan data/relasi existing.
Rollback ke API/CMS lama setelah ada row null tidak boleh diasumsikan aman.
Lihat rincian rilis dan rollback di [plan API](01-api-plan.md#kompatibilitas-rilis-dan-rollback).

## Format laporan wajib dari setiap agent pelaksana

Agent yang mengerjakan salah satu project **harus mengirim laporan handoff
tertulis kepada agent koordinator/pemeriksa sebelum pekerjaan dinyatakan selesai**. Laporan
minimal berisi:

1. Perilaku yang benar-benar dibuat dan daftar file/migration yang berubah.
2. Kontrak request/response atau alur UI yang siap dipakai project berikutnya,
   termasuk contoh data kosong, sukses, dan error yang relevan.
3. Command tes/build/type-check yang benar-benar dijalankan beserta hasilnya;
   untuk UI sertakan viewport, screenshot 390/1440, dan temuan overflow.
4. Cara menguji hasilnya dengan data lokal/staging yang aman, termasuk batas yang
   belum diverifikasi. Jangan menyebut fitur live hanya dari tes lokal.
5. Commit/head SHA jika pekerjaan di-commit, serta perubahan lokal lain yang
   sengaja tidak disentuh. Jangan stage atau commit pekerjaan orang lain.

Agent koordinator/pemeriksa kemudian membaca diff dan kontrak aktual, memeriksa tes serta
bukti UI, mencocokkan handoff dengan plan, dan mencatat temuan sebelum tahap
berikutnya atau PR rilis. Checklist dalam dokumen ini tidak otomatis membuktikan
implementasi selesai.
