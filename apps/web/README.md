# Nuxt Minimal Starter

## CI web — tahap pertama

Workflow [Check Web](../../.github/workflows/ci-web.yml) tersedia di source.
Targetnya PR ke `dev`, `staging`, atau `main` yang mengubah web, layer `@eth/ui`,
konfigurasi pnpm/manifest/lockfile root, atau workflow itu sendiri. Workflow juga
bisa dipicu manual setelah tersedia di default branch.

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
aplikasi. Keberhasilan workflow di GitHub belum terbukti sampai ada run.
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

Verifikasi dari root: `pnpm --filter web typecheck`, `pnpm --filter web build`,
`pnpm --filter web test:articles`, dan `git diff --check`.

Setelah build, jalankan `CHROME_BIN=/path/to/chrome pnpm --filter web test:articles:browser`
untuk menguji navigasi detail di Chrome/Chromium. Fixture menahan respons API
sampai loading terlihat, lalu memeriksa histori, kegagalan API, retry, 404,
hydration, dan overflow pada matriks viewport. Isi `ARTICLE_BROWSER_ARTIFACTS`
dengan direktori tujuan jika ingin menyimpan screenshot 390px dan 1440px.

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

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.
