# Frontend artikel publik dari API

**Checkpoint 1 Desember 2026:** integrasi pembaca artikel ke API sudah dirilis.
Operator mengonfirmasi promosi `dev` → `staging` → `main` semalam berhasil tanpa
masalah setelah bootstrap launcher VM. URL API dan network per environment
ikut disinkronkan dalam rilis. Lihat [status deployment](../../deploy/README.md)
dan [alur rilis terpadu](../deployment/release-flow.md). Checklist rinci di bawah
merupakan daftar penerimaan yang masih perlu direkonsiliasi; keberhasilan
pipeline tidak otomatis membuktikan migrasi tujuh artikel, kesetaraan metadata,
atau matriks responsive lengkap.

Pembaruan keputusan 27 November 2026. Dashboard CMS berada di `apps/cms`;
rencana dan checklist-nya sekarang ada di [fase CMS](../cms/00-phases.md) serta
[frontend CMS](../cms/01-frontend-plan.md). Dokumen ini berfokus pada integrasi
artikel di website `apps/web`, yang dikerjakan setelah rilis CMS/API ke production
dan merge perubahan teruji ke `main`.

Sebelum mengubah `apps/web`, baca `docs/frontend-architecture.md` dan
`docs/responsive-guidelines.md` sepenuhnya, periksa staged/unstaged diff, serta
pertahankan desain existing. Kontrak API tetap mengikuti [plan API](01-api-plan.md).

## Prasyarat dan handoff CMS

- [ ] CMS login/create sudah dirilis dan API production dapat membaca artikel baru.
- [x] Perubahan backend/CMS dan integrasi web tersedia pada `main`. Pekerjaan
  rutin berikutnya dilakukan di `dev` dan dipromosikan melalui PR.
- [ ] Migrasi tujuh artikel mempertahankan slug, tanggal asli, isi, media, tag,
  key points, penulis, dan banner. Uji lokal/staging sebelum cutover production.
- [ ] Tetapkan prosedur import HTML lama: beberapa file memuat H4, list, link,
  atau tabel yang belum diterima create API. Jangan menghapus struktur tersebut
  diam-diam untuk menyatakan migrasi identik. Tes Airwaybill 27 November adalah
  contoh create baru dengan tanggal server dan HTML disederhanakan.
- [ ] Jangan menampilkan tautan CMS yang menjanjikan artikel sudah tampil di
  website sampai fase integrasi ini selesai. Hasil CMS awal diverifikasi via API.

## Inventaris frontend publik

- [ ] Petakan seluruh pemakai `articleCatalog.ts` dan `articleSlugs.ts`: daftar,
  detail, pencarian/tag/kategori, halaman penulis, carousel/rekomendasi, sitemap,
  serta route indexable. Tidak membuat sumber slug statis baru.
- [ ] Cocokkan kebutuhan komponen dengan respons public read API. Gunakan adapter
  kecil bila perlu; jangan mengimpor source backend atau menyalin aturan bisnis.
- [ ] Simpan baseline publik 1440px sebelum mengubah komponen; jalankan matriks
  responsive dan pemeriksaan overflow setelah integrasi.
- [x] Konfigurasikan akses server web ke API production/staging secara privat:
  `NUXT_API_BASE_URL=http://api:3001` melalui network egress API masing-masing.
  Konfigurasi ikut alur launcher; rilis kedua environment dilaporkan berhasil.
  Hostname API layanan lama tetap terpisah.

## Fase 4 — Pembaca publik dari API

- [ ] Setelah tujuh artikel dimigrasi dan diverifikasi di database lokal, ubah
   halaman `/artikel`, `/artikel/[slug]`, pencarian, tag, carousel,
   rekomendasi, dan halaman penulis Baariq agar membaca API. Pertahankan
   urutan/tampilan yang sudah ada bila tidak ada permintaan desain baru.
- [ ] Ambil data utama di server melalui `useAsyncData`/`useFetch`, sehingga HTML
   awal memuat konten dan metadata artikel. Tangani loading/error dan 404
   dengan benar. Jangan menyimpan katalog hasil API sebagai data statis baru.
- [ ] Pertahankan daftar isi dari H2/H3 dan dukungan renderer artikel lama untuk H4,
   daftar, tautan, dan tabel; API harus mengirim HTML yang sudah dibersihkan.
   Pastikan body tidak memperkenalkan overflow pada layar sempit.
- [ ] Ganti gambar CTA statis dengan komponen berbasis data banner: title,
   description, dan ilustrasi dari API. Hanya kontrol WhatsApp yang menjadi
   tautan; nomor/URL WhatsApp dan teks email tetap dari konfigurasi statis
   frontend. Perubahan banner bersama tercermin pada fetch detail berikutnya.
- [ ] Tampilkan nama, jabatan, bio, dan LinkedIn milik author dari API pada kartu
  penulis. Pertahankan halaman Baariq yang ada. Untuk penulis baru, jangan
  arahkan “Lihat Profil” ke halaman Baariq; profil dinamis menyusul setelah
  rilis create.
- [ ] Ganti sitemap dan route indexable statis dengan daftar slug dari API saat
   request, dengan cache singkat/invalidation yang membuat artikel baru segera
   terlihat. Pertahankan canonical, title, meta description, OG image,
   `BlogPosting`/`CollectionPage` JSON-LD, pagination, dan 404. Gambar OG
   memakai cover; URL absolut dibentuk dari origin production yang benar.
- [ ] Hapus ketergantungan runtime pada `articleCatalog.ts` hanya setelah semua
   pembaca dan tujuh URL lama lolos perbandingan. Jangan menghapus aset lokal
   yang masih dipakai route lain.

- [ ] **Fase 4 frontend selesai:** tujuh artikel lama tetap punya URL, isi, tanggal,
  cover, dan metadata yang benar. Satu artikel baru muncul di daftar, pencarian,
  tag, detail, rekomendasi yang relevan, dan sitemap tanpa deploy ulang. SSR
  berisi artikel dan metadata; slug tidak ada menghasilkan 404.

## Responsive dan verifikasi UI

- [ ] Ikuti `docs/responsive-guidelines.md`: mobile-first, breakpoint Tailwind 4,
  target sentuh, focus, tidak ada overflow, dan desktop existing 1440px tetap
  identik untuk perubahan yang hanya menyasar mobile/tablet.
- [ ] Uji viewport 320, 390, 768, 1023, 1024, 1280, dan 1440px; sertakan layar
  laptop pendek. Periksa halaman login, form, preview, daftar, detail, dan
  navigasi. Ambil screenshot 390px serta 1440px. Catat keterbatasan karena
  referensi form mobile/desktop Figma belum tersedia.
- [ ] Jalankan type-check/build frontend yang tersedia dan `git diff --check`.
  Verifikasi SSR dan sitemap pada runtime lokal, bukan hanya navigasi klien.

## Rilis integrasi web — setelah CMS production

- [ ] Bootstrap website pada subdomain staging sesuai
  [rencana web staging](../web-staging-plan.md), lalu arahkan ke API staging.
- [ ] Batasi staging untuk tim internal dan pasang `noindex`.
- [ ] Pastikan canonical staging tidak diterbitkan sebagai URL production.
- [ ] Siapkan jalur deploy web dari branch `staging` yang terpisah dari workflow
  production `main`.
- [ ] Uji artikel dari CMS muncul pada SSR web staging, daftar, detail, pencarian,
   filter, penulis, dan sitemap tanpa rebuild.
- [ ] Setelah data production dimigrasi dan API production sehat, alihkan web
  production dari katalog lokal ke API.
- [ ] Jalankan smoke test domain production dan catat commit SHA serta hasilnya.
- [ ] **Integrasi web selesai:** staging dan production membaca API lingkungan
  masing-masing, alur create → read lulus, dan metadata publik terverifikasi.

Pengembangan UI CMS, editor artikel lama, dan dashboard daftar data nyata berada
pada roadmap CMS tersendiri; halaman profil penulis dinamis tetap fase lanjutan.

## Handoff banner detail mobile

- Adapter web menormalkan media dari `GET /articles/:slug`; field yang absen
  atau media yang tidak dapat dirender tidak menggagalkan artikel. BFF dan
  cache detail per slug tidak berubah.
- Urutan tetap isi → banner → FAQ → penulis. Di bawah 1024 px, gambar mobile
  dirender dari SSR tanpa teks tambahan, dengan tautan hanya bila override valid.
  Jika gambar tidak ada atau
  gagal dimuat, tampilkan CTA mobile lama. Mulai 1024 px, CTA desktop tetap
  menggunakan ilustrasi desktop. Sidebar dan cover SEO tidak berubah.
- Verifikasi lokal memakai Nitro hasil build, Chrome, dan fixture loopback.
  Matriks 320, 390, 768, 1023, 1024, 1280, 1440 px serta 1280 × 480 lulus.
  Screenshot desktop 1440 × 900 identik byte-for-byte dengan baseline untuk
  artikel dengan dan tanpa data mobile; fallback 390 × 900 juga identik.
  Perbandingan dilakukan setelah transisi navbar selesai pada kedua build.
  Frame Figma tidak tersedia untuk perbandingan.
- Sebelum merilis web, terapkan migration `20261223120000_add_article_banner_mobile_image`,
  verifikasi API mengirim kontrak baru, dan rilis CMS yang dapat menyimpan file
  beserta alt. Kelulusan fixture lokal bukan verifikasi rilis atau storage nyata.

## Handoff link banner artikel

Backend mengirim `banner.linkUrl: string | null` pada objek banner. CMS menyediakan
input opsional pada halaman Buat/Edit dan dialog Tambah banner di editor. PUT
tanpa field mempertahankan link; mengirim string kosong menghapusnya. Respons
simpan harus mengonfirmasi link yang dikirim eksplisit. Pemeriksaan hasil simpan
hanya membaca dan menampilkan nilai server, tanpa menimpa isian lokal. Artikel
dan draft tetap merujuk `bannerId`; tidak ada opsi tab baru atau toggle nofollow.
Urutan rilis: migration `20261224130000_add_article_banner_link_url` → API → CMS → web.

Adapter web memakai `banner.linkUrl` dari detail, tanpa endpoint baru. Nilai
absen, kosong, atau tidak valid diperlakukan seperti `null`. Nilai valid boleh
berupa HTTP(S) absolut dengan hostname atau path internal berawalan tepat satu
`/`, maksimal 2.048 karakter Unicode. Validasi tidak mengambil URL atau menulis
ulang query dan fragmen.

Satu tujuan digunakan untuk tombol desktop **Konsultasi Gratis**, gambar
mobile/tablet yang tersedia, dan tombol fallback jika gambar tidak ada atau
gagal dimuat. Tanpa override, gambar tetap noninteraktif dan tombol mengarah ke
WhatsApp bawaan. Semua anchor CTA banner, termasuk WhatsApp bawaan dan path
internal, memakai `target="_blank"` dan `rel="nofollow noopener noreferrer"`.
Ilustrasi maupun area banner desktop bukan tautan. Layout, ukuran, email, CTA
sidebar global, dan kebijakan link pemakai komponen lain tetap sama.

`pnpm --filter web test:articles` menguji validasi adapter. Setelah build,
`pnpm --filter web test:articles:ssr` memeriksa anchor di HTML mentah dan
`CHROME_BIN=/path/to/chrome pnpm --filter web test:articles:browser` memeriksa
DOM, aktivasi mouse/keyboard, jumlah tab, fallback, dan pemulihan gambar. Set
`ARTICLE_BROWSER_ARTIFACTS` untuk menyimpan screenshot dan
`ARTICLE_BROWSER_BASELINE` untuk membandingkan dengan build sebelumnya. Fixture
loopback tidak memverifikasi deployment, storage, atau layanan WhatsApp nyata.

## Handoff CTA sidebar global

Satu pengaturan publik memasok gambar di bawah TOC pada semua detail artikel,
mulai 1024 px. Ini bukan banner di dalam isi artikel dan tidak mengubah slot
mobile, halaman panduan, atau metadata. Link opsional; untuk tab baru, web
menetapkan `target="_blank"` dan `rel="noopener noreferrer"` sendiri.

Sebelum cutover, pastikan migration `20261224120000_article_sidebar_cta_settings`
sudah diterapkan dan API tujuan mengembalikan envelope publik yang valid.
Konfigurasi CMS boleh belum diisi: `200 data: null` mempertahankan gambar lama
secara identik. `404`, `5xx`, atau respons tidak valid bukan kondisi kosong;
tanpa snapshot sebelumnya, area gambar disembunyikan dan artikel tetap tampil.
Tidak ada operasi reset/hapus dari web. Perubahan CMS terlihat pada fetch
berikutnya, sesuai cache global 60 detik, bukan melalui invalidasi lintas aplikasi.

Perintah dan kebijakan cache: [README web](../../apps/web/README.md#cta-sidebar-artikel-global).
Verifikasi menggunakan Nitro hasil build, API/asset fixture lokal, serta Chrome
headless. Tidak ada frame Figma yang tersedia atau pengujian storage dan
environment tujuan. Kelulusan fixture bukan bukti cutover.

