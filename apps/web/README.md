# ETH Cargo Web

Website publik berbasis Nuxt: landing page, artikel, glosarium, kalkulator kargo
dan transfer RMB. [Peta deployment](../../docs/deployment-map.md) menjelaskan
hubungan CI, runner VM dan rilis; panduan ini berfokus pada aplikasi web.

## CI web — tahap pertama

Workflow [Check Web](../../.github/workflows/ci-web.yml) tersedia di source.
Targetnya PR ke `dev`, `staging`, atau `main` yang mengubah web, layer `@eth/ui`,
konfigurasi pnpm/manifest/lockfile root, atau workflow itu sendiri. Workflow juga
bisa dipicu manual setelah tersedia di default branch.

```mermaid
flowchart LR
    PR["PR sesuai filter web"] --> INSTALL["Frozen install<br/>Nuxt prepare"]
    INSTALL --> TYPES["Typecheck"]
    TYPES --> TEST["Tes logika"]
    TEST --> BUILD["Build web"]
```

Jalankan dari root dengan Node.js 24 dan versi pnpm pada `packageManager` root,
tanpa `.env` aplikasi atau layanan tambahan:

```sh
pnpm --filter 'web...' install --frozen-lockfile &&
  pnpm --filter web typecheck &&
  pnpm --filter web test:logic &&
  pnpm --filter web build
```

Instalasi mencakup web dan `@eth/ui`; `postinstall` web menjalankan `nuxt prepare`
untuk membuat tipe sebelum typecheck. `test:logic` menjalankan
`articles.test.ts`, `calculator.test.ts`, `rmbTransfer.test.ts`, dan
`duckingProducts.test.ts`. Tes artikel memakai fixture HTTP di `127.0.0.1`,
jadi bukan unit test murni. Tahap ini tidak menguji SSR hasil build, browser,
screenshot, database, atau provider nyata. Build tidak memerlukan secret aplikasi.

**Verifikasi lokal, 16 Desember 2026:** frozen install, typecheck, 26 tes logika,
dan build lulus pada macOS dengan Node 24.18.1 dan pnpm 12.14.0, tanpa `.env`
aplikasi. Run GitHub kemudian dikonfirmasi sukses pada 16 Desember;
[bukti dan cakupannya](../../docs/audit/web-ci-review-2026-12-16.md#penerimaan-github--diperiksa-16-desember-164725-wib)
dipisahkan dari hasil lokal dan kondisi runtime setelah rilis.
Required status checks dan aturan branch tidak diubah; pengaturan dan
verifikasinya memerlukan akses admin terpisah. Keberadaan workflow saja tidak
berarti check yang gagal memblokir merge.

## Tarif pengiriman kargo

Form estimasi kargo di `/` dan `/calculator` membaca `GET /cargo-rates` melalui
BFF publik `/api/cargo-rates`. Mode harga per layanan berasal dari CMS: input
manual, satu harga tetap, atau dropdown opsi tarif. Jika konfigurasi tidak
tersedia, perhitungan dinonaktifkan dan pengunjung diarahkan untuk mencoba lagi
atau menghubungi CS. Lihat [pengaturan tarif kargo](../../docs/cargo-shipping-rates.md).

## Kurs estimasi RMB

`/`, `/transfer-rmb`, dan `/calculator-transfer-rmb` membaca public `GET /rmb-rate`
melalui BFF no-store `/api/rmb-rate` dengan `NUXT_API_BASE_URL` privat existing.
Tidak ada autentikasi, key provider, polling, atau retry otomatis. Satu context
per halaman menyediakan kurs saat SSR dan dipakai juga oleh contoh perhitungan.
Hitung selalu mengambil snapshot baru. Hasil yang sudah tampil tidak berubah
diam-diam; kurs final dikonfirmasi CS.

Verifikasi dari root (build sebelum suite BFF/SSR):

```sh
pnpm --filter web build
pnpm --filter web test:rmb-rate
pnpm --filter web test:calculator
pnpm --filter web typecheck
git diff --check
CHROME_BIN=/path/to/chrome RMB_BROWSER_ARTIFACTS=/tmp/web-rmb-rate-artifacts node apps/web/tests/rmb-rate-browser.mjs
```

Browser smoke biasa memakai API fake loopback. Untuk smoke dengan NestJS dan
CMS lokal, arahkan `RMB_SMOKE_BACKEND_ORIGIN` dan `RMB_SMOKE_CMS_ORIGIN` ke
instance terisolasi, isi `RMB_SMOKE_CMS_EMAIL`/`RMB_SMOKE_CMS_PASSWORD` dengan
akun fixture `CMS_ACCESS`, dan gunakan database disposable dengan margin awal
90, sumber 2841.15, scheduler disabled, dan tanpa key. Smoke ini menyimpan
margin 100. Prosedur dan hasil ada di [handoff web](../../docs/rmb-rate/03-web-plan.md#10-hasil-verifikasi-lokal).

## Artikel dari API

Halaman `/artikel`, pencarian, tag, detail, dan profil penulis memakai backend
NestJS. Jalankan API pada port 3001 dan web pada port 3000. Base URL backend
diatur melalui `NUXT_API_BASE_URL` (default lokal `http://localhost:3001`),
bersifat privat di server Nuxt. Pada deployment, isi URL yang dapat dijangkau
dari container web; `localhost` di container bukan host atau container API.
Deployment/config jaringan backend belum diubah oleh integrasi frontend ini.

Pola client mengikuti CMS: plugin Axios, service di `app/services/api`, lalu
TanStack Vue Query melalui composable. Browser mengakses BFF `/api/articles`
dan `/api/article-homepage`; SSR mengakses backend langsung. QueryClient dibuat
per request, lalu cache di-dehydrate ke payload Nuxt dan di-hydrate di browser
agar konten SEO tersedia pada HTML awal tanpa fetch ulang saat hydration.

Hero, populer, dan kategori memakai `GET /article-homepage`. Untuk mempertahankan
filter beberapa tag, pilihan urutan, dan pagination UI existing secara benar,
katalog diambil dari **seluruh** halaman `GET /articles?limit=100` dan di-cache
selama satu menit; filter dan pagination tampilan masih berjalan lokal. Ketika
katalog membesar, pindahkan sorting/multi-tag ke kontrak backend sebelum beralih
ke pengambilan satu halaman saja. View All kategori memfilter katalog lewat slug
`?category=...`. Detail mengambil `GET /articles/:slug`, termasuk metadata SEO,
banner, dan profil penulis. Sitemap juga memakai daftar artikel dari API.

Data lokal `app/content/articleCatalog.ts` dan HTML lama dipertahankan sebagai
sumber migrasi; halaman publik tidak lagi memakai fallback ke katalog tersebut.
Artikel lama yang belum dimigrasikan tidak muncul dan detailnya menghasilkan
404. Respons kosong, kegagalan API, dan slug tidak ditemukan ditangani terpisah.

Tautan pada `bodyHtml` mempertahankan pilihan `noopener`, `noreferrer`,
`nofollow`, dan `sponsored` yang disanitasi API, termasuk `rel=""` bila semua
pilihan dilepas, pada BFF, HTML awal SSR, dan navigasi browser. Tautan tetap
memakai `target="_blank"`; web tidak menambahkan atau menghapus pilihan per
tautan. API yang mendukung seluruh pilihan harus siap sebelum checkbox CMS
digunakan; perubahan konten terlihat setelah fetch detail berikutnya sesuai
cache per slug, tanpa rebuild web.

Verifikasi dari root: `pnpm --filter web typecheck`, `pnpm --filter web build`,
`pnpm --filter web test:articles`, dan `git diff --check`.

Setelah build, jalankan `CHROME_BIN=/path/to/chrome pnpm --filter web test:articles:browser`
untuk menguji navigasi detail di Chrome/Chromium. Fixture menahan respons API
sampai loading terlihat, lalu memeriksa histori, kegagalan API, retry, 404,
hydration, dan overflow pada matriks viewport. Isi `ARTICLE_BROWSER_ARTIFACTS`
dengan direktori tujuan jika ingin menyimpan screenshot 390px dan 1440px.

### CTA sidebar artikel global

Detail `/artikel/:slug` membaca `GET /article-sidebar-cta` saat SSR melalui
API privat, dan melalui `GET /api/article-sidebar-cta` (`no-store`) saat
navigasi klien. Keduanya publik, tanpa sesi atau token CMS. Satu query global
dipakai untuk semua slug, bukan bagian dari respons detail atau katalog.

- Envelope sukses dengan `data: null` memakai `article-cta.webp` lama tanpa
  tautan. Jika konfigurasi valid, gambar memakai URL, alt, dan dimensi dari
  API. Sidebar tetap mulai 1024 px, di bawah daftar isi; banner isi dan
  gambar mobile tidak memakai pengaturan ini.
- `linkUrl: null` menghasilkan gambar biasa. Link valid selalu membuka tab
  baru dengan `rel="noopener noreferrer"`, termasuk konfigurasi lama.
- Request gagal atau respons rusak bukan `data: null`: snapshot sukses yang
  masih ada tetap dipakai; tanpa snapshot, hanya area CTA yang disembunyikan.
  Gambar konfigurasi yang gagal dimuat disembunyikan beserta tautannya, tanpa
  mengganti cache atau memakai aset fallback. URL baru dicoba lagi.

Cache Vue Query mengikuti `staleTime` 60 detik, tanpa polling, retry berulang,
atau refetch saat fokus. Snapshot SSR yang sukses dibawa ke browser tanpa GET
ulang saat hydration. Perubahan CMS terlihat pada reload atau saat navigasi
memicu fetch setelah cache kedaluwarsa, tanpa rebuild web. Kegagalan SSR tidak
langsung diulang saat hydration; kunjungan artikel berikutnya dapat membaca lagi.

Tes service, BFF/SSR, dan Chrome ikut `test:articles`, `test:articles:ssr`, dan
`test:articles:browser` (build sebelum dua suite terakhir). Untuk perbandingan
screenshot, jalankan suite browser pada build sebelum perubahan dengan
`ARTICLE_BROWSER_ARTIFACTS`, lalu pada build baru dengan direktori tujuan
berbeda dan `ARTICLE_BROWSER_BASELINE` menunjuk direktori baseline.

Prasyarat cutover: migration `20261224120000_article_sidebar_cta_settings` dan
endpoint API publik siap. **Konfigurasi awal CMS tidak wajib**: `200` dengan
`data: null` mempertahankan gambar lama. Lihat [handoff web](../../docs/article-cms/02-frontend-plan.md#handoff-cta-sidebar-global).

### Gambar mobile banner detail artikel

`/artikel/:slug` membaca `banner.mobileImage` dan `banner.mobileImageAlt` dari
respons detail yang sama; tidak ada endpoint, request detail, atau cache banner
terpisah. Di bawah 1024 px, slot banner menampilkan gambar saja dengan URL, alt,
dan dimensi intrinsik dari API. Gambar mengisi lebar slot CTA mobile existing
tanpa crop. Jika gambar tidak ada, tidak valid, atau gagal dimuat, slot kembali
ke CTA mobile existing. URL baru dan navigasi ke artikel lain mendapat percobaan
pemuatan baru. Desktop mulai 1024 px, gambar sidebar, dan cover untuk Open
Graph/BlogPosting tetap tidak berubah.

SSR merender cabang awal berdasarkan data; CSS `lg:hidden` menentukan
visibilitas saat resize. Perubahan dari CMS terlihat pada fetch detail atau
reload berikutnya sesuai cache per slug yang sudah ada, tanpa rebuild web.
Tes adapter, SSR, dan Chrome memakai API loopback dan aset lokal/sintetis.
Set `ARTICLE_BROWSER_ARTIFACTS` untuk menyimpan screenshot banner 390/1440 px.
Urutan rilis: migration `20261223120000_add_article_banner_mobile_image` → API
dengan field mobile → CMS → web. Lihat [handoff CMS](../cms/README.md#gambar-mobile-untuk-banner-artikel)
dan [catatan frontend](../../docs/article-cms/02-frontend-plan.md#handoff-banner-detail-mobile).

### FAQ artikel publik

Detail `/artikel/:slug` merender `data.faq` dalam kolom isi artikel, sesudah
banner CTA dan sebelum profil penulis, tanpa request tambahan. FAQ memakai
layout satu kolom yang ringkas. FAQ null, field absen, atau bentuk tidak valid
tidak membuat section. Hanya `answerHtml` dari detail publik yang sudah disanitasi API dirender
sebagai HTML; urutan item dan atribut link dipertahankan tanpa batas panjang
input CMS. FAQ layanan tetap memakai fallback teks biasa dan slot CTA existing.
FAQ masuk HTML awal SSR dan cache detail per slug; perubahan konten terlihat
pada fetch berikutnya, bukan melalui push dari CMS.

Jalankan `pnpm --filter web test:articles:ssr` **setelah build**. Tes memulai
Nitro dan API fixture di port loopback sementara, lalu memeriksa raw HTML,
metadata, HTTP 200/404/502, dan cache header BFF tanpa database/Spaces nyata.
Hasil Chrome, matriks viewport, screenshot, dan batas verifikasi lokal dicatat
dalam [handoff web](../../docs/article-cms/05-faq-web-plan.md#hasil-implementasi-lokal).

### Glosarium publik

`NUXT_PUBLIC_GLOSSARY_ENABLED` default `false`. Jangan aktifkan sampai API
nullable dan katalog pada environment tujuan siap serta konten/copy disetujui
editorial. Untuk preview lokal, set `NUXT_PUBLIC_GLOSSARY_ENABLED=true`,
`NUXT_API_BASE_URL` ke origin API privat lokal, dan `NUXT_PUBLIC_SITE_URL` ke
origin web lokal (wajib untuk sitemap pada build production). Toggle runtime ini
mengendalikan glosarium, menu Insights desktop/mobile, footer, BFF dan sitemap;
tidak ada bypass query. Kembalikan ke `false` untuk menutup semuanya kembali.
Mulai ulang server setelah mengubah environment. Untuk preview terpisah dari
server dev yang sudah berjalan, jalankan hasil build dengan `NITRO_PORT=3100`
dan environment di atas, lalu buka `http://localhost:3100/glossary`.

SSR membaca `GET /glossary` langsung, browser memakai `GET /api/glossary`.
Filter `letter` dan pencarian `q` tidak dikirim upstream; keyword tanpa artikel tetap tampil sebagai
teks. `/glossary?letter=other` berisi `#`; URL lama `/glossary/:letter` dialihkan
ke filter, dan URL detail istilah tetap 404. Semua variasi yang berhasil dimuat
memakai canonical `/glossary`, satu-satunya URL di sitemap glosarium. Hasil
pencarian `?q=` tetap memakai `noindex, follow`.

Setelah `pnpm --filter web build`, jalankan `pnpm --filter web test:glossary`
dan `CHROME_BIN=/path/to/chrome pnpm --filter web test:glossary:browser`.
Keduanya memakai fixture lokal tanpa database. `GLOSSARY_BROWSER_ARTIFACTS`
menentukan direktori screenshot. Lihat [handoff web](../../docs/glossary/03-web-plan.md#handoff-implementasi-lokal).

## Setup

Jalankan dari root repository dengan Node.js 24 dan pnpm sesuai `packageManager`
root. Konfigurasi layanan lokal mengikuti [panduan development](../../docs/development.md).

```bash
pnpm install --frozen-lockfile
```

## Development Server

```bash
pnpm --filter web dev
```

Web tersedia di `http://localhost:3000`. API dan aplikasi lain dijalankan
sesuai kebutuhan melalui panduan development; jangan memakai credential VM
sebagai fixture tes.

## Production

Build dan preview lokal dari root:

```bash
pnpm --filter web build
pnpm --filter web preview
```

Perintah ini bukan deployment VM. Rilis staging/production melalui PR dan
[workflow deployment](../../docs/deployment-map.md#ikuti-satu-perubahan-ke-staging).
