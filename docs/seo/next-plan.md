# Rencana lanjutan SEO ETH Cargo

Terakhir diperbarui: 4 Desember 2026 (Asia/Jakarta).
Status: **Tahap 1.1 selesai; implementasi Tahap 1.2, audit SSR Tahap 1.4, dan
verifikasi hydration/navigasi SPA sampel selesai di workspace lokal**. Tahap 1.3
awalnya ditunda sampai integrasi API blog; artikel sekarang sudah memakai API
publik CMS. Audit ulang lengkap direct request/navigasi tetap tercantum pada
Tahap 1.3. Persiapan repository Tahap 2 serta implementasi
lokal Tahap 3 sudah selesai. Konfigurasi VM dan schema/canonical homepage pada
Quick Tunnel memiliki bukti audit November; domain tujuan, pemeriksaan publik
yang lebih luas, dan Search Console perlu diverifikasi ulang untuk sitemap baru.
Dokumen ini tidak merupakan izin melakukan
commit atau push.

**Pembaruan sitemap 3 Desember 2026:** commit `372c5ef` sudah di-push ke `dev`.
Indeks sitemap, 19 halaman umum, dan sitemap artikel per 100 URL sudah diuji
lokal. Promosi melalui PR, verifikasi deployment publik, dan pengiriman indeks
ke Search Console belum dibuktikan oleh pengujian ini. Status area selain
sitemap mempertahankan bukti bertanggal November kecuali disebutkan berbeda.

Implementasi metadata sheet `Structure` (title, description, dan keyword yang
tersedia) telah selesai dan diverifikasi pada HTML awal localhost untuk 23
route. Status per baris, pengecualian Aplikasi/Blog, dan peninjauan konten yang
masih terbuka ada di [checklist metadata](metadata-checklist.md).

## Tujuan dan konteks

Perbaiki semantik, ketepatan respons halaman, dan kesiapan SEO produksi tanpa
mengubah styling, layout, interaksi yang valid, atau wording existing.

Baca [progres SEO](progress.md), [instruksi repository](../../AGENTS.md),
[arsitektur frontend](../frontend-architecture.md), dan
[pedoman responsive](../responsive-guidelines.md) sebelum implementasi. Periksa git
status serta staged/unstaged diff dan pertahankan pekerjaan pengguna.

Temuan yang mendasari rencana:

- SSR sudah aktif. Audit 25 URL lokal menemukan konten pada HTML respons awal.
  Tidak diperlukan konversi ke SSR atau penambahan `ssr: true` untuk mengaktifkannya.
- Audit awal menemukan `/blog/search` dan `/blog/tags` belum memiliki H1; temuan
  tersebut sudah ditangani pada Tahap 1.1 dan `noindex, follow` tetap dipertahankan.
- Audit awal menemukan `lang="id"` baru dipasang khusus homepage; Tahap 1.2 sudah
  memindahkannya ke konfigurasi head global Nuxt.
- Audit awal menemukan detail blog membentuk judul dari slug yang tidak dikenal.
  Implementasi `/artikel/[slug]` sekarang membaca API publik dan meneruskan
  kondisi artikel tidak ditemukan sebagai HTTP 404; audit navigasi dan seluruh
  tautan tetap perlu diperbarui setelah migrasi CMS.
- Audit awal menemukan spec deployment belum meneruskan
  `NUXT_PUBLIC_SITE_URL`; persiapan repository Tahap 2 sekarang sudah
  meneruskannya. Pada 10 November, konfigurasi tersebut dipasang di VM dan
  schema homepage terlihat pada HTML Quick Tunnel.
- Audit awal belum menemukan canonical dan sitemap; implementasi lokal Tahap 3
  sekarang sudah menambah keduanya serta mengganti `robots.txt` statis dengan
  route dinamis. Canonical homepage sudah terlihat pada Quick Tunnel; sitemap
  dan robots belum diperiksa ulang setelah deploy.

Temuan merupakan snapshot repository dan audit lokal, bukan bukti kondisi container
Cloudflare yang aktif. Schema glossary tetap dilewati sesuai permintaan pengguna.

## Tahap 1 — Perbaikan teknis lokal

### 1. H1 untuk halaman pencarian dan tag blog

- [x] Di `apps/web/app/components/marketing/blog/AllArticles.vue`, gunakan heading
  dinamis: `h2` untuk varian `directory`, `h1` untuk `search-results` dan `tag-results`.
- [x] Pertahankan teks `All Article`, `Search Result`, dan `Tags`, beserta ID,
  class, dan atribut heading existing. Jangan menambahkan heading duplikat.
- [x] Pastikan `/blog` tetap memiliki tepat satu H1 dan heading section-nya H2.

### 2. Bahasa dokumen global

- [x] Pasang `htmlAttrs: { lang: 'id' }` pada konfigurasi head global Nuxt.
- [x] Hapus deklarasi khusus homepage yang menjadi redundant; jangan mengubah
  metadata atau schema homepage lainnya.
- [x] Periksa HTML direct-request pada 25 URL audit; semuanya memuat tepat satu
  `lang="id"` dan menghasilkan HTTP 200.
- [x] Periksa kembali setelah navigasi SPA di browser. Audit Chrome headless pada
  10 November 2026 memastikan head metadata route sampel tetap benar setelah
  hydration; `lang="id"` tetap berasal dari konfigurasi global dan Safari masih
  belum diuji.

### 3. Validasi artikel dan HTTP 404

Prasyarat API sudah tersedia. Pemeriksaan source pada 4 Desember 2026 menemukan
detail publik di `/artikel/[slug]` memakai data CMS; temuan ini tidak menggantikan
audit browser/deployment yang lengkap. Respons API 404 ditangani sebelum
metadata dan `BlogPosting`; kegagalan upstream lainnya menjadi 502. Judul
berasal dari CMS, bukan fallback dari sembarang slug.

- [ ] Uji daftar/detail dengan data CMS aktual untuk memastikan validasi slug
  mengikuti API publik, tanpa whitelist artikel sementara yang terpisah.
- [ ] Audit seluruh tautan featured, popular, kategori, daftar, dan related
  articles pada data CMS aktual.
- [ ] Uji slug tidak dikenal, draft, dan artikel terjadwal melalui direct request
  serta navigasi aplikasi. Pastikan HTTP 404 tanpa `BlogPosting` yang tertinggal.
  Tidak perlu membuat desain error baru dalam scope ini.

### 4. Metadata saat navigasi

- [x] Pertahankan `noindex, follow` pada pencarian/tag blog. Direct-request SSR
  juga memastikan search/tag tidak memuat schema artikel atau daftar blog.
- [x] Uji perpindahan search/tag, detail blog, dan daftar blog. Metadata robots,
  title, `lang`, canonical, dan JSON-LD mengikuti halaman aktif serta tidak
  tertinggal pada audit Chrome headless. Safari masih belum diuji.

## Tahap 2 — Konfigurasi dan validasi deployment

Persiapan repository dan pemasangan di VM sudah dilakukan. Pengujian domain final
tetap menjadi langkah operasional terpisah.

**Audit awal 9 November 2026:** Quick Tunnel
`https://runtime-keith-plaza-naval.trycloudflare.com` masih aktif dan boleh dipakai
untuk pengujian sementara. Direct-request ke `/` dan `/blog` menghasilkan HTTP
200, tetapi runtime `siteUrl` masih kosong dan schema tidak muncul. Homepage masih
memiliki `lang="id"`, sedangkan `/blog` belum, sehingga deployment juga belum
memuat perubahan lokal Tahap 1.2. Audit ini hanya memeriksa kondisi publik; belum
ada konfigurasi repository, VM, container, atau tunnel yang diubah pada saat
audit. Persiapan repository kemudian diselesaikan. Pada 10 November konfigurasi
VM dipasang dan schema/canonical homepage diverifikasi melalui Quick Tunnel.

- [x] Tambahkan mekanisme runtime environment untuk `NUXT_PUBLIC_SITE_URL` pada
  Compose bootstrap dan spec web-only. Simpan nilai environment aktual di VM,
  jangan hardcode domain sementara atau memasukkan secret ke repository.
- [x] Cocokkan mekanisme tersebut dengan helper deployment: helper memakai
  environment bersih dan `--env-file /dev/null`, sehingga `.env` lokal tidak
  otomatis diteruskan. Jangan hanya menambahkan variabel ke laptop.
- [x] Dokumentasikan lokasi konfigurasi runtime, cara pemasangan, dan validasi
  spec di `deploy/README.md`. Salinan Compose/helper root-owned di VM tidak
  otomatis diperbarui oleh push frontend.
- [x] Uji build production dengan site URL terisi dan kosong: nilai terisi memberi
  schema ber-origin benar; nilai kosong tetap mengikuti behavior existing.
- [x] Gunakan URL Cloudflare aktif untuk pengujian sementara dan ganti hanya
  container web; gateway/tunnel tetap berjalan.
- [ ] Saat domain final tersedia, ganti nilai site URL dan jalankan ulang deploy
  web secara terencana.
- [ ] Verifikasi HTML publik: H1, konten utama, metadata, schema, dan URL gambar
  tersedia dengan origin yang benar pada halaman prioritas. Schema dan canonical
  homepage pada Quick Tunnel sudah lolos; cakupan lain masih menunggu.

**Prasyarat operasional berikutnya:** konfirmasi domain final dan akses operator
sebelum mengganti konfigurasi. Jangan menganggap URL Quick Tunnel tetap berlaku.

## Tahap 3 — Canonical dan sitemap sebelum peluncuran SEO

**Prasyarat operasional:** domain final dan daftar konten yang siap diindeks harus
dikonfirmasi sebelum aktivasi publik/Search Console. Implementasi lokal memakai
runtime site URL, allowlist halaman umum, dan API artikel terbit. Search/filter,
glossary placeholder, error, draft, dan artikel terjadwal tidak diiklankan.

- [x] Tambahkan canonical absolut dengan domain yang konsisten dengan schema.
  Buang fragment dan parameter pelacakan. Tentukan kebijakan untuk parameter
  pengubah konten sebelum implementasi; jangan membuang semua query tanpa audit.
- [x] Ubah `/sitemap.xml` menjadi indeks yang menunjuk `/sitemap-page.xml` dan
  `/sitemap-artikel.xml?page=n`; jumlah sitemap artikel mengikuti pagination API.
- [x] Isi sitemap halaman dengan 19 URL dari allowlist bersama, termasuk `/artikel`.
  Pisahkan ketergantungannya dari API agar tetap tersedia saat API artikel gagal.
- [x] Isi sitemap artikel dari API publik, maksimal 100 URL per halaman, dengan
  `lastmod` dari `updatedAt` CMS. Jangan mengarang tanggal halaman umum.
- [x] Kembalikan 400 untuk parameter halaman sitemap yang tidak valid, 404 untuk
  halaman yang kosong/di luar rentang, dan error saat API gagal. Tanpa artikel
  terbit, indeks hanya menunjuk sitemap halaman.
- [x] Tambahkan URL sitemap pada `robots.txt`. Jangan memblokir crawling halaman
  yang perlu dibaca crawler untuk menemukan instruksi `noindex`.
- [x] Perlakukan Quick Tunnel sebagai lingkungan validasi sementara, bukan target
  indexing atau Search Console. `robots.txt` tetap mengizinkan crawling agar
  instruksi `noindex` dapat dibaca. Bukti image dan header Quick Tunnel berasal
  dari November; sitemap baru pada commit `372c5ef` belum diverifikasi di publik.
  Respons Quick Tunnel saat audit mengirim `X-Robots-Tag: none`; periksa kebijakan
  header pada domain tujuan sebelum indexing.
- [ ] Promosikan perubahan melalui PR `dev` → `staging` → `main`, dengan review
  dan merge oleh pengguna. Catat SHA image runtime; SHA tidak boleh disimpulkan
  hanya dari kesamaan source tree antarbranch.
- [ ] Pada domain tujuan, periksa indeks, sitemap halaman, seluruh halaman sitemap
  artikel, serta `robots.txt`: XML valid, origin konsisten, target HTTP 200,
  dan pembaruan publish/edit CMS terlihat pada URL serta `lastmod`.
- [ ] Konfirmasi apakah lingkungan domain final merupakan staging atau target
  indexing sebelum mengubah kebijakan indexing. `robots.txt` mengatur crawling;
  pencegahan indexing menggunakan `noindex` atau pembatasan akses yang sesuai.
- [ ] Selaraskan kebijakan `noindex` dengan tim SEO: mereka memprioritaskannya
  untuk halaman setelah login yang memerlukan autentikasi. Web saat ini belum
  memiliki route tersebut. Tinjau kembali `noindex, follow` pada `/blog/search`
  dan `/blog/tags` serta kebijakan placeholder sebelum domain final aktif;
  jangan menganggap `noindex` sebagai pengganti autentikasi.
- [ ] Setelah domain final aktif, verifikasi kepemilikan di Search Console dan
  kirim `/sitemap.xml` melalui akun yang diotorisasi. Sitemap turunan ditemukan
  melalui indeks; tidak perlu mendaftarkan tiap `?page=n` secara manual.

`priority` dan `changefreq` adalah petunjuk opsional protokol, bukan penentu
peringkat atau jadwal crawl. Google mengabaikan keduanya. `0.9` merupakan versi
namespace XML. Rujukan: [protokol Sitemap](https://www.sitemaps.org/protocol.html)
dan [panduan sitemap Google](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).

Canonical merupakan sinyal pilihan URL utama, bukan jaminan pilihan Google.
[Panduan canonical Google](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
Perbedaan crawling dan indexing dijelaskan dalam
[panduan robots.txt Google](https://developers.google.com/search/docs/crawling-indexing/robots/intro).

**Pembaruan lokal 16 November 2026:** pagination daftar `/blog` sekarang mempunyai
URL `?page=n`, tautan yang dapat diikuti crawler, dan self-canonical per halaman.
Halaman 1 serta parameter pelacakan mengarah ke canonical bersih; nomor halaman
tidak valid menampilkan halaman 404 di browser. Sitemap tetap mengecualikan blog
sampai konten published dan validasi slug artikel siap. Verifikasi status HTTP,
HTML respons mentah, serta domain final masih diperlukan sebelum menyatakan
kesiapan indexing publik.

Catatan 16 November di atas adalah riwayat sebelum integrasi CMS; artikel terbit
kini masuk sitemap terpisah. Lihat [bukti terbaru](audit-history.md#pembaruan-sitemap-3-desember-2026).

**Keputusan 18 November 2026:** sesuai arahan pemilik proyek, canonical semua
halaman pagination `/blog?page=n` diubah agar menunjuk ke `/blog`. URL dan tautan
antarhalaman tetap tersedia. Ini menyimpang dari rekomendasi Google untuk
self-canonical per halaman pagination; periksa hasil pemilihan canonical Google
setelah konten final dan domain final tersedia. Perubahan masih lokal dan perlu
diverifikasi pada HTML publik setelah deployment.

## Verifikasi dan kriteria selesai

- [x] Jalankan `pnpm --filter ./apps/web build`, pemeriksaan tipe yang tersedia
  sesuai repository, dan `git diff --check`.
- [x] Verifikasi sitemap 3 Desember: `pnpm --filter web typecheck`,
  `pnpm --filter web build`, dan `pnpm --filter web test:sitemaps` lulus;
  XML indeks/halaman/artikel lolos schema XSD resmi melalui `xmllint`.
  Fixture mencakup pagination 105/201/0 artikel, invalid query, 404, kegagalan API,
  dan production tanpa site URL. Bukti ini bersifat lokal.
- [x] Ulangi pemeriksaan 25 URL di [arsip audit](audit-history.md): HTTP 200 untuk URL valid,
  konten utama dalam HTML awal, satu H1, `lang="id"`, dan schema sesuai halaman.
- [ ] Uji slug valid serta `artikel-tidak-ada`, `article-0`, `article-01`, dan
  `article-99999`: yang tidak terdaftar harus HTTP 404 tanpa `BlogPosting`.
  Uji lewat direct request dan navigasi aplikasi.
- [x] Uji hydration browser, navigasi SPA, pagination blog, dan accordion FAQ;
  tidak ditemukan metadata tertinggal atau hydration mismatch pada sampel audit.
- [ ] Untuk perubahan heading, ambil baseline visual lalu cek viewport 320, 390,
  768, 1023, 1024, 1280, dan 1440px sesuai pedoman responsive. Tampilan, wrapping,
  focus state, dan overflow tidak boleh mengalami regresi; bandingkan screenshot
  390px dan 1440px. Laporkan bila referensi Figma tidak dapat diakses.
- [ ] Untuk tahap domain final, periksa canonical/sitemap/schema memakai origin
  yang sama, URL `noindex` tidak masuk sitemap, serta seluruh URL sitemap valid.
  Canonical dan schema homepage sudah terlihat pada Quick Tunnel.
- [x] Perbarui `progress.md` per tahap: perubahan, bukti verifikasi, batasan,
  dan status lokal versus deployment. Jangan centang pekerjaan yang belum diuji.

## Pekerjaan lanjutan di luar implementasi ini

- Audit performa dan Core Web Vitals berdasarkan pengukuran, baru tentukan
  optimasi gambar, font, JavaScript, atau caching yang diperlukan.
- Audit metadata berbagi (Open Graph/Twitter) dan preview gambar secara terpisah.
- Finalisasi konten dan tanggal artikel bersama pemilik konten. Jangan mengganti
  lorem ipsum atau wording tanpa permintaan pengguna.
- Tidak menambah schema glossary, mengubah desain, atau mengerjakan backend.

Urutan: **Tahap 1 → konfigurasi dan verifikasi deployment → canonical dan sitemap
setelah domain serta konten siap**. Bagian 1.1, implementasi 1.2, dan audit SSR
1.4 telah dijalankan. API CMS untuk artikel dan sitemap sudah terhubung;
audit ulang menyeluruh Tahap 1.3 masih diperlukan. Hydration dan navigasi
SPA sampel untuk 1.2/1.4 sudah diverifikasi dengan Chrome headless. Persiapan
repository Tahap 2 sudah selesai;
pemasangan VM dan verifikasi schema/canonical homepage Quick Tunnel sudah
dicatat pada audit November. Pemisahan sitemap Tahap 3 sudah di-push ke `dev`;
pemeriksaan halaman, endpoint publik lain, origin domain tujuan, dan Search
Console tetap memerlukan verifikasi terpisah.
