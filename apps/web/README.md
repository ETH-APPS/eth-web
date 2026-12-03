# Nuxt Minimal Starter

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
