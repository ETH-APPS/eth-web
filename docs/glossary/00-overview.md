# Rencana fitur glosarium

**Status 7 Desember 2026: API/database diimplementasikan lokal di `dev`.**
Kontrak dan bukti pengujian ada di [handoff API](01-api-plan.md#hasil-implementasi-dan-handoff-api).
CMS/web masih rencana; belum ada migration/deployment staging atau production.

## Tujuan dan keputusan produk

Tim konten mengisi **keyword/istilah yang tampil** dan memilih **satu artikel
tujuan** dari artikel yang sudah terbit. Banyak keyword boleh menuju artikel
yang sama. Satu keyword hanya boleh punya satu tujuan. Pengunjung memilih
keyword di glosarium lalu langsung membuka `/artikel/{slug}`. Tidak ada halaman
definisi/detail glosarium, isi HTML istilah, atau tautan otomatis di body artikel
pada tahap ini.

Referensi UI pengguna adalah daftar istilah A–Z dengan pencarian, kelompok huruf,
dan kontrol “View more”. Source [halaman glosarium](<../../apps/web/app/pages/(marketing)/glossary/index.vue>)
sudah mempunyai bentuk itu, tetapi [datanya](../../apps/web/app/composables/useGlossaryData.ts)
masih placeholder dan [middleware](../../apps/web/app/middleware/glossary-unavailable.ts)
memaksa seluruh route glosarium menjadi 404. Model/API kini tersedia pada source
lokal; menu CMS belum ada. [Dokumen SEO](../seo/progress.md) meminta konten final sebelum
route diaktifkan dan diiklankan dalam sitemap.

Karena keyword adalah entitas yang dikelola terpisah dan relasinya banyak-ke-satu
terhadap artikel, tambahkan tabel `GlossaryEntry`. Jangan menyalahgunakan kategori,
tag, judul artikel, atau daftar statis web sebagai tempat penyimpanan. Simpan
`articleId`, bukan URL; slug artikel terbit sudah immutable menurut
[kontrak API artikel](../../apps/api/README.md#manajemen-artikel-dan-draft).

## Urutan pekerjaan dan batas tiap project

1. [API dan database](01-api-plan.md): migration additive, kontrak CMS/publik,
   validasi, proteksi artikel yang direferensikan, dan tes HTTP.
2. [CMS](02-cms-plan.md): menu serta form keyword + pemilih artikel, proxy
   bersesi, daftar, edit, hapus, dan pemeriksaan browser.
3. [Web publik](03-web-plan.md): ganti placeholder dengan API, arahkan keyword
   ke artikel, aktifkan route setelah konten siap, serta verifikasi SSR/SEO/UI.
4. Uji terpadu di staging menggunakan data nonproduction: buat keyword di CMS,
   buka glosarium dan artikel tujuan di web, ubah tujuan, lalu uji penghapusan.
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
- Hanya artikel dengan `publishedAt <= sekarang` yang boleh dipilih dan tampil
  pada glosarium. Draft dan artikel terjadwal tidak ditampilkan. Perubahan draft
  revisi belum mengubah tautan ke artikel live.
- Saat judul artikel berubah, label keyword tetap milik entri glosarium; tujuan
  tetap memakai slug artikel yang sama. Mengubah tujuan hanya mengubah relasi
  entri, bukan artikel.
- Artikel yang masih direferensikan tidak boleh dihapus. CMS perlu menampilkan
  pesan agar editor memindahkan atau menghapus entri lebih dahulu.
- Daftar glosarium kosong tidak memakai istilah rekaan. API sukses mengembalikan
  daftar kosong; web menampilkan empty state. Error upstream tetap error.
- Route detail placeholder `/glossary/:letter/:slug` tetap 404; semua tautan
  keyword pada UI baru harus menuju `/artikel/:slug`.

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
