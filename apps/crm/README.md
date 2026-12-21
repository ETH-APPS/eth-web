# ETH Cargo CRM

Fondasi aplikasi dashboard CRM berbasis Nuxt, terpisah dari CMS dan web publik.
Saat ini `/` dan `/login` menampilkan kartu **Segera hadir** dengan logo ETH Cargo
serta warna, font, dan bentuk kartu mengikuti login CMS.

## CI dan rilis

[Check CRM](../../.github/workflows/ci-crm.yml) memakai runner GitHub-hosted
untuk PR yang cocok dengan filter CRM, shared UI dan source deployment terkait.
Workflow juga dapat dipicu manual. Smoke memeriksa runtime lokal terisolasi,
bukan login bisnis atau database operasional.

```mermaid
flowchart LR
    PR["PR sesuai filter CRM"] --> CHECK["Docker target check<br/>Typecheck dan build"]
    CHECK --> RUNTIME["Build image runtime"]
    RUNTIME --> SMOKE["Smoke HTTP<br/>Container network none"]
```

Rilis stack menjalankan CRM sebagai komponen wajib sesudah web. Marker `ready`
adalah prasyarat provisioning, bukan toggle untuk melewati CRM. Staging
menyiapkan image; production mempromosikan exact image ID staging setelah
guard. Diagram lengkap ada di [peta deployment](../../docs/deployment-map.md).

## Menjalankan lokal

Dari root repository:

```bash
pnpm install --frozen-lockfile
pnpm dev:crm
```

Buka `http://localhost:3003`. `pnpm dev` dari root juga mengenali CRM melalui
workspace dan Turborepo. CRM dapat dijalankan sendiri tanpa API, database, atau
file `.env`.

Untuk menjalankan semua aplikasi, memahami prefix log Turbo, atau memulihkan
dependency yang hilang, lihat [panduan development lokal](../../docs/development.md).

## Lokasi edit

- `app/pages/index.vue`: teks placeholder, termasuk alias `/login`.
- `app/layouts/auth.vue`: kartu dan logo, mengikuti shell login CMS.
- `app/assets/css/main.css`: style CRM dan import fondasi `@eth/ui`.
- `public/logo.png`: salinan identik logo CMS.
- `nuxt.config.ts`: konfigurasi aplikasi, judul browser, dan `noindex, nofollow`.
- `server/api/health.get.ts`: pemeriksaan server; `GET /api/health` menghasilkan
  `{"status":"ok"}` tanpa memanggil API atau database.

## Arah integrasi

CRM nantinya memakai backend NestJS `apps/api` dan database yang sama dengan CMS
pada environment masing-masing. Database staging dan production tetap terpisah.
Permission `CRM_ACCESS` sudah ada di backend; autentikasi CRM, sesi, dashboard,
dan fitur bisnis belum dihubungkan pada tahap placeholder. Tidak ada login palsu
atau form yang mengirim data.

Fondasi warna dan Poppins berasal dari `packages/ui`. Dockerfile, check PR,
deployment staging/production, promosi image, dan retensi storage sudah disiapkan
di repository dan sudah aktif di VM. Sejak 6 Desember 2026 Named Tunnel langsung
ke `crm-staging:3000` / `crm-production:3000`, dengan HTTPS dan noindex terverifikasi
tanpa Caddy. Hostname aktif: `crm-staging.ethcargoindo.com` dan
`crm.ethcargoindo.com`. Alur rilis dan catatan aktivasi ada di
[runbook deployment CRM](../../docs/deployment/crm.md).

## Verifikasi

```bash
pnpm --filter crm typecheck
pnpm --filter crm build
git diff --check
```

Verifikasi fondasi lokal: typecheck dan build lulus; `/`, `/login`, dan
`/api/health` merespons HTTP 200 pada server development maupun build production.
Kedua halaman diperiksa di Chrome pada lebar 320, 390, 768, 1023, 1024, 1280,
dan 1440px, serta 1280×600. Seluruh 16 kombinasi rute/viewport bebas overflow
dan error runtime; logo serta Poppins tampil, dan halaman tidak memanggil API
bisnis. Screenshot 390/1440px memakai CMS existing sebagai referensi gaya;
referensi Figma CRM belum tersedia.
