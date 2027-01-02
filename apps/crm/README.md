# ETH Cargo CRM

Fondasi aplikasi dashboard CRM berbasis Nuxt, terpisah dari CMS dan web publik.
`/login` menyediakan login email/password yang terhubung ke backend. Halaman `/`
adalah beranda terproteksi; fitur bisnis dashboard masih dalam pengembangan.
Logo, warna, font, dan bentuk kartu mengikuti login CMS.
Pembeda login CRM berupa label **CRM · Operasional**, keterangan akses CRM,
dan tombol **Masuk ke CRM**. Password dapat ditampilkan/disembunyikan melalui
tombol berlabel yang dapat digunakan dengan keyboard.

## Login dan pembatasan akses

- Browser mengirim kredensial ke `POST /api/auth/login` pada server Nuxt CRM.
  Server meneruskan ke `/auth/login`, lalu mewajibkan `permissions` berisi
  `CRM_ACCESS`. Role `STAFF` atau label admin saja, maupun `CMS_ACCESS` saja, tidak
  cukup. Akun tanpa akses mendapat HTTP 403; refresh token baru dicabut dan
  tidak ada sesi CRM yang diberikan.
- Access/refresh token disimpan pada bagian `secure` cookie sesi terenkripsi
  `eth-crm-session`, bukan localStorage atau JSON respons browser. Cookie
  HttpOnly, SameSite=Lax, Secure pada production, terpisah dari sesi CMS.
- Middleware navigasi memanggil `GET /api/auth/me`; server memeriksa ulang
  permission terbaru melalui API, termasuk setelah refresh. Pencabutan akses
  menolak permintaan dan menghapus cookie. Navigasi langsung/reload ke `/`
  tanpa sesi mengarah ke `/login`. HTML shell SPA bukan data privat.
- `POST /api/auth/logout` mencabut refresh token dan menghapus sesi CRM.
  Login/logout memerlukan Origin yang cocok dengan `NUXT_CRM_ORIGIN`.
- Refresh paralel dengan cookie yang sama berbagi satu rotasi di proses Nuxt;
  hasil disimpan singkat untuk request yang masih membawa cookie lama, seperti
  CMS. Deployment multi-instance perlu routing sesi konsisten atau koordinasi
  refresh lintas instance sebelum diperluas. Gangguan upstream sementara tidak
  otomatis menghapus sesi. BFF fitur CRM berikutnya wajib memanggil
  `currentCrmUser(event)`; guard API `CRM_ACCESS` tetap otoritatif.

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

Buka `http://localhost:3003/login`. `pnpm dev` dari root juga mengenali CRM melalui
workspace dan Turborepo. Jalankan API di port 3001 agar login berfungsi; CRM tidak
mengakses database secara langsung. Health dan shell aplikasi dapat berjalan
tanpa backend.

Opsional salin `.env.example` ke `.env` dalam `apps/crm` untuk menyesuaikan
`NUXT_API_BASE_URL` dan `NUXT_CRM_ORIGIN`. Origin harus sesuai alamat browser
(termasuk port). Default lokal: `http://localhost:3001` dan
`http://localhost:3003`.

Sebelum merilis staging/production, operator harus mengisi `NUXT_API_BASE_URL`
internal, `NUXT_CRM_ORIGIN` HTTPS yang tepat, dan `NUXT_APP_SECRET` acak minimal
32 karakter yang berbeda antar-environment dan dari CMS. Compose membaca
`/etc/eth-crm/<environment>/crm.env`; ikuti [runbook deployment CRM](../../docs/deployment/crm.md)
untuk provisioning, approval transisi, dan recovery. Development memakai secret
otomatis Nuxt. Akun/permission dikelola melalui
proses provisioning backend existing, bukan diberi otomatis saat login.

Untuk menjalankan semua aplikasi, memahami prefix log Turbo, atau memulihkan
dependency yang hilang, lihat [panduan development lokal](../../docs/development.md).

## Lokasi edit

- `app/pages/login.vue`: form login dan pesan akses ditolak.
- `app/pages/index.vue`: beranda terproteksi dan logout.
- `app/middleware/auth.global.ts`: verifikasi sesi saat navigasi.
- `server/api/auth/` dan `server/utils/auth.ts`: BFF dan lifecycle sesi CRM.
- `app/layouts/auth.vue`: kartu dan logo, mengikuti shell login CMS.
- `app/assets/css/main.css`: style CRM dan import fondasi `@eth/ui`.
- `public/logo.png`: salinan identik logo CMS.
- `nuxt.config.ts`: konfigurasi aplikasi, judul browser, dan `noindex, nofollow`.
- `server/api/health.get.ts`: pemeriksaan server; `GET /api/health` menghasilkan
  `{"status":"ok"}` tanpa memanggil API atau database.

## Arah integrasi

CRM memakai backend NestJS `apps/api` dan database yang sama dengan CMS
pada environment masing-masing. Database staging dan production tetap terpisah.
Permission `CRM_ACCESS` sudah ada di backend dan dipakai login/sesi CRM. Dashboard
bisnis dan layar remittance belum diimplementasikan pada tahap login ini.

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
pnpm --filter crm test:auth
CHROME_BIN='/path/to/chrome' pnpm --filter crm test:browser
git diff --check
```

Tes HTTP menjalankan server Nuxt build asli dengan upstream auth sintetis,
tanpa database atau API operasional. Mencakup izin CRM/CMS/customer/admin,
penyimpanan token, Origin, rate limit, refresh concurrent, revocation, dan logout.
Tes browser memakai profil Chrome disposable; menguji form, toggle password
dengan keyboard, route guard, penolakan izin, reload, logout, overflow pada tujuh
lebar viewport dan screenshot
390/1440px. Verifikasi implementasi login: typecheck dan build lulus, seluruh
13 tes HTTP lulus, browser login/403/reload/revocation/logout lulus, tujuh lebar
viewport dan 1280×600 bebas overflow. Screenshot login 390/1440px diperiksa.
Tidak ada Figma login CRM yang tersedia; shell dan form mengikuti CMS existing.

Catatan baseline sebelum integrasi login: typecheck dan build lulus; `/`, `/login`, dan
`/api/health` merespons HTTP 200 pada server development maupun build production.
Kedua halaman diperiksa di Chrome pada lebar 320, 390, 768, 1023, 1024, 1280,
dan 1440px, serta 1280×600. Seluruh 16 kombinasi rute/viewport bebas overflow
dan error runtime; logo serta Poppins tampil, dan halaman tidak memanggil API
bisnis. Screenshot 390/1440px memakai CMS existing sebagai referensi gaya;
referensi Figma CRM belum tersedia.
