# ETH Cargo CMS

Dashboard internal berbasis Nuxt. Login, sesi HttpOnly, refresh token, logout,
dan penjagaan route sudah terhubung ke API. CMS menyediakan editor Tiptap,
draft dan penerbitan artikel, pengelolaan kategori/tag/banner dan media, serta
pengaturan glosarium, margin kurs RMB, tarif kargo, halaman panduan impor,
serta profil akun dan avatar.

## CI CMS tahap pertama

[Check CMS](../../.github/workflows/ci-cms.yml) berjalan di runner GitHub-hosted
`ubuntu-latest` untuk PR ke `dev`, `staging`, atau `main` yang mengubah CMS,
`packages/ui`, konfigurasi dependency root, atau workflow ini. Workflow juga
bisa dipicu manual. Workflow ini tidak melakukan deployment.

```mermaid
flowchart LR
    PR["PR sesuai filter CMS"] --> INSTALL["Frozen install<br/>CMS dan shared UI"]
    INSTALL --> TYPES["Typecheck"]
    TYPES --> BUILD["Build CMS"]
    BUILD --> HTTP["Tes HTTP<br/>CMS dan API simulasi di loopback"]
```

Run GitHub telah diterima pada 17 Desember; [laporan CI CMS](../../docs/audit/cms-ci-review-2026-12-17.md)
menjelaskan bukti dan cakupannya. Untuk alur sesudah merge, baca
[peta deployment](../../docs/deployment-map.md).

Untuk mengulang pemeriksaan dari root salinan bersih tanpa dotenv atau
kredensial operasional, gunakan Node.js 24 dan pnpm `12.14.0`. Jalankan berurutan
dan berhenti bila ada langkah gagal:

```sh
pnpm --filter 'cms...' install --frozen-lockfile &&
pnpm --filter cms typecheck &&
pnpm --filter cms build &&
CHROME_BIN= pnpm --filter cms test:http
```

Filter `cms...` menyertakan `@eth/ui`, Nuxt Layer yang dibutuhkan CMS. Build
harus selesai sebelum tes HTTP karena fixture menjalankan
`.output/server/index.mjs`. `test:http` memilih sembilan file secara eksplisit:
`auth-session.test.mjs`, `glossary.test.mjs`, `rmb-rate-settings.test.mjs`,
`cargo-rates.test.mjs`, `import-guide.test.mjs`, `profile.test.mjs`,
`banner.test.mjs`, `sidebar-cta.test.mjs`, dan `dashboard.test.mjs`. Fixture menjalankan CMS
dan API simulasi di loopback dengan akun dan secret sintetis. Tidak perlu
PostgreSQL, API NestJS, bucket, provider nyata, atau kredensial aplikasi.

Dengan `CHROME_BIN` kosong, tepat satu kasus browser existing di
`cargo-rates.test.mjs` dilewati; kasus HTTP di file itu tetap dijalankan. Hasil
CI ini bukan bukti UI/browser lulus. Script browser smoke lain dan integrasi
`glossary-integration.mjs` serta `profile-integration.mjs` (NestJS/PostgreSQL)
tidak diikutkan.

Workflow tidak otomatis menjadi required check. Pengaturan dan verifikasi gate
merge terpisah di GitHub; jangan mewajibkan check ini tanpa memperhitungkan
filter path, karena PR yang tidak memicunya dapat tertahan dengan status pending.

## Menjalankan lokal

Dari root repository:

```bash
pnpm dev:cms
```

CMS tersedia di `http://localhost:3002`. Aplikasi lain dapat dijalankan sendiri:

```bash
pnpm dev:web
pnpm dev:api
```

`pnpm dev` menjalankan seluruh package yang memiliki script `dev`.

Salin `.env.example` menjadi `.env`, lalu isi:

- `NUXT_API_BASE_URL`: URL privat API NestJS, lokalnya `http://localhost:3001`.
- `NUXT_CMS_ORIGIN`: origin CMS persis, lokalnya `http://localhost:3002`.
- `NUXT_APP_SECRET`: secret session yang berbeda per environment, minimal 32
  karakter di staging/production. Buat nilai tetap untuk lokal dengan
  `openssl rand -base64 32` dan simpan hasilnya di `apps/cms/.env`. Nuxt dapat
  membuat secret otomatis saat development jika nilainya belum diisi.

Browser hanya memanggil `/api` pada origin CMS. Access dan refresh token disimpan
di bagian secure session server, bukan localStorage atau state Vue. Cookie bernama
`eth-cms-session`, host-only, HttpOnly, SameSite Lax, dan Secure pada HTTPS.

### Sesi saat idle dan deployment

Access token API berlaku 15 menit; refresh token dan cookie CMS berlaku 30 hari.
Tidak ada batas idle 15 menit. Request terproteksi melakukan refresh ketika
access token mendekati kedaluwarsa, termasuk saat menyimpan setelah lama mengedit.
Refresh token dirotasi sekali pakai dan hash-nya tersimpan di PostgreSQL.

Error refresh sementara (timeout, koneksi putus, atau 5xx) diteruskan ke form
tanpa menghapus cookie. Pengguna dapat mencoba menyimpan kembali setelah API pulih.
Respons refresh 401/403 atau hilangnya `CMS_ACCESS` tetap menghapus sesi.
Server CMS membagikan hasil rotasi selama 15 detik kepada request/tab yang masih
membawa cookie lama; masa token dihitung dari hasil refresh pertama.

Deployment mengganti API lebih dulu, lalu CMS; request selama pergantian API
bisa gagal sementara. Recreate container tidak dengan sendirinya menghapus
sesi: `NUXT_APP_SECRET` harus tetap sama dan database/volume PostgreSQL dipertahankan.
Mengganti secret CMS akan membuat cookie existing tidak dapat dibaca.
Cache hasil refresh berada di satu proses CMS, sehingga tidak mengoordinasikan
replica atau bertahan setelah restart. Jika API sudah merotasi token tetapi
respons/cookie baru hilang, login ulang masih mungkin diperlukan; pemulihan kasus
tersebut memerlukan koordinasi sesi yang persisten.

Uji regresi menjalankan build CMS melalui HTTP dengan API simulasi terisolasi,
tanpa mengakses database atau Spaces. Termasuk token akses kedaluwarsa, simpan
draft, request bersamaan/terlambat, gangguan API, izin, logout, serta restart CMS:

```bash
pnpm --filter cms build
pnpm --filter cms test:auth
pnpm --filter cms typecheck
```

### Diagnosis `502 API unavailable`

Jika login atau daftar artikel mengembalikan 502, cek port API dan log `api:dev`.
Warning `NUXT_APP_SECRET` berkaitan dengan sesi CMS. API yang gagal startup
menyebabkan koneksi CMS ke port 3001 ditolak.

```bash
curl --fail --silent --show-error http://localhost:3001/health
curl --fail --silent --show-error http://localhost:3002/api/health
```

Pemeriksaan pertama mencakup koneksi PostgreSQL. Pemeriksaan kedua mengecek
respons server CMS. Keduanya juga dipakai dalam
[deployment CMS](../../docs/cms/02-deployment-plan.md#health-check-cms-dan-api).

## Lokasi kerja UI

### Dashboard dan kerja tim SEO

`/dashboard` menampilkan empat total dari snapshot API, aksi cepat, artikel
terbaru, kategori beserta hitungan artikel, tag beserta jumlah yang tidak
ditampilkan, dan perubahan terbaru. Daftar lengkap dengan pagination tersedia
di `/dashboard/articles` dan `/dashboard/changes`. Untuk pencarian/filter,
buka manajemen artikel di `/articles`. Tombol kategori/tag menggunakan halaman
taksonomi yang sama dan aksi cepat langsung membuka form tambah yang sesuai.
Panel Aksi Cepat memakai aset banner lokal `public/dashboard-quick-actions.png`
sebagai latar dekoratif; tombolnya tetap berupa tautan yang bisa diakses keyboard.
Dashboard dan manajemen `/articles` memakai `CmsArticleList` yang sama untuk
kartu dan tabel. Dashboard memakai baris ringkas dengan garis pemisah di desktop;
panel yang sempit memakai susunan bertumpuk. Judul dan ringkasan masing-masing
satu baris dengan elipsis bila panjang. Aksi per baris hanya Ubah dan Hapus.
Ringkasan berasal dari API dashboard; filter dan pagination manajemen artikel
tidak digabung.

Browser memakai Axios dan TanStack Vue Query. Tiga GET `/api/cms/dashboard`,
`/api/cms/dashboard/articles`, dan `/api/cms/dashboard/changes` diteruskan ke
path NestJS yang tetap dengan `cmsAccessToken()` dan `private, no-store`; URL
privat API dan Bearer tidak dikirim ke browser.

Total artikel = terbit + terjadwal + draft baru, tanpa menghitung salinan revisi
atau angka pertumbuhan. Perubahan terbaru hanya mencerminkan kondisi resource
yang masih ada, bukan audit trail dan bukan informasi pelaku edit. Kegagalan
API menampilkan coba lagi, bukan angka nol. Mutasi artikel/draft, banner, dan
taksonomi menginvalidasi snapshot dan daftar dashboard; buka kembali atau
fokuskan jendela untuk memuat ulang status jadwal. Tidak ada polling atau push.
Ikuti [kontrak dashboard](../../docs/cms/06-dashboard-api-handoff.md).

Seluruh anggota dengan `CMS_ACCESS` dapat melihat, mengedit, menerbitkan, dan
menghapus artikel/draft seluruh tim. Penulis asli tetap dipertahankan meskipun
rekan lain mengedit atau menerbitkan. Media artikel dapat dipakai bersama;
konflik versi draft/revisi tetap perlu ditinjau, bukan ditimpa otomatis.

Verifikasi lokal 2 Januari 2027:

```sh
pnpm --filter cms typecheck
pnpm --filter cms build
CHROME_BIN= pnpm --filter cms test:http
CHROME_BIN=/path/to/chrome node apps/cms/test/dashboard-browser.mjs
CHROME_BIN=/path/to/chrome node apps/cms/test/article-revision-browser.mjs
git diff --check
```

- Typecheck, build, dan pemeriksaan diff lulus. HTTP CMS: 50 lulus, 1 kasus
  browser tarif opsional dilewati; tiga tes dashboard mencakup sesi/izin, query,
  pagination, cache, dan status error upstream.
- Chrome dengan API sintetis memeriksa loading/error/retry/kosong, cover gagal,
  draft belum lengkap, pemetaan tautan, pagination, form tambah taksonomi,
  konflik hapus glosarium, dan refetch setelah mutasi. Tidak ada overflow
  horizontal pada 320, 390, 768, 1023, 1024, 1280, 1440 px dan 1280×540;
  breakpoint navigasi, target 44 px, Tab, Enter, Escape, dan fokus dialog lulus.
  Screenshot 390/1440 ada di direktori temp `cms-dashboard-consumer-artifacts`
  (override `DASHBOARD_BROWSER_ARTIFACTS`). Smoke editor revisi juga lulus,
  termasuk konflik versi dan alur draft/terjadwal.
- Lima suite API terarah (`cms-dashboard`, `article-management`, `cms-articles`,
  `public-articles`, dan `openapi-errors`): 154 lulus di PostgreSQL 17 UTF-8
  disposable. Cakupan ini termasuk kolaborasi dua akun dan penulis asli.
- Referensi hanya screenshot desktop yang dilampirkan, tanpa Figma atau desain
  mobile; layout mobile mengikuti pedoman repo dan shell CMS tidak diubah.
  Browser dan NestJS diuji terpisah; belum ada uji browser lintas-engine atau
  deployment. API dashboard harus tersedia sebelum consumer CMS dirilis.

### Profil akun dan avatar

Klik **nama/inisial akun di kanan atas** untuk membuka **Profil** (`/profile`)
dan mengubah profil akun yang sedang login. Form memuat data melalui
`/api/auth/me`, lalu menyimpan perubahan
melalui satu `PATCH /api/cms/profile` ke endpoint NestJS
[`PATCH /cms/profile`](../api/README.md#profil-cms-dan-avatar). Proxy hanya memakai
URL API privat dan token sesi server; mutation memeriksa Origin CMS serta
membatasi multipart hingga 6 MiB, termasuk request chunked. Tidak ada retry
mutation otomatis atau token di localStorage.

- Nama depan/belakang dan slug penulis dapat diubah. Email ditampilkan read-only.
  Slug memakai huruf kecil/angka dan tanda hubung, maksimal 180 karakter.
  Slug yang sudah dipakai atau dicatat sebagai URL lama ditolak tanpa menghapus
  isian. URL penulis lama diarahkan ke slug terbaru; slug lama tetap dicadangkan.
- Akun yang mempunyai AuthorProfile dapat mengubah jabatan, bio teks biasa,
  dan LinkedIn; akun lainnya tetap dapat menyimpan nama serta avatar.
- **Pilih foto** menerima JPEG/PNG/WebP maksimal 5 MiB. File dipratinjau lokal;
  belum diunggah sampai **Simpan profil**. Gambar rusak tetap diperiksa oleh API.
- **Hapus foto** menandai penghapusan pada simpan berikutnya. **Batalkan perubahan
  foto** mengembalikan foto tersimpan. Object URL preview dibebaskan saat diganti,
  dibatalkan, berhasil disimpan, atau halaman ditinggalkan.
- Tombol **Simpan profil** mengirim multipart `profile` berisi JSON field yang
  berubah dan/atau `avatar` berisi file. Nama, detail penulis, dan foto disimpan
  lewat satu request. `removeAvatar: true` berada di JSON dan tidak dikirim
  bersamaan dengan file baru. Field yang tidak berubah tidak ikut dikirim.
- Setelah sukses, form memakai respons profil terbaru dan nama header mengikuti
  sesi. Bio serta URL avatar tidak dimasukkan ke cookie sesi agar tetap di bawah
  batas 4 KiB. Area akun di header menampilkan foto tersimpan; tanpa foto atau
  saat gambar gagal dimuat, tampil inisial. Header dan form berbagi cache profil
  Vue Query per akun; mengganti/menghapus foto langsung memperbarui header setelah
  simpan berhasil. Foto yang masih berupa preview lokal tidak mengganti header.
  Area akun menjadi tautan profil dengan target sentuh minimal 44 px. Menu Pengaturan di sidebar dihapus;
  URL lama `/settings` mengarah ke `/profile`.
- Error field nested tampil inline; isian serta file yang dipilih dipertahankan
  saat simpan gagal. Error upload yang diketahui dapat dicoba kembali. Timeout,
  koneksi terputus, atau error server dengan hasil yang belum jelas menahan retry
  sampai **Periksa profil tersimpan** dipilih. Pembacaan ulang mempertahankan
  isian lokal dan memperlihatkan data/foto server untuk ditinjau. Tidak ada version
  profil di API; perubahan field yang sama dari beberapa tab mengikuti simpan
  terakhir. Refresh query tidak menimpa form yang sedang diubah.
- **Batalkan perubahan** memerlukan konfirmasi. Navigasi keluar/reload saat ada
  perubahan memberi peringatan; navigasi saat simpan berjalan ditahan. Error
  401/403 mempertahankan form dan menyediakan **Masuk kembali**.

File utama: `app/components/CmsProfileForm.vue`,
`app/composables/useCmsProfile.ts`, `app/services/api/profile.ts`, dan
`server/api/cms/profile.patch.ts`. Kontrak API, migration
`20261222130000_add_user_avatar_object_key`, serta `SPACES_AVATAR_PREFIX` privat
per environment harus tersedia sebelum memakai fitur. API/migration dirilis
lebih dahulu, CMS berikutnya; frontend tidak mempunyai credential bucket.

```sh
pnpm --filter cms typecheck
pnpm --filter cms build
pnpm --filter cms test:profile
CHROME_BIN=/path/to/chrome node apps/cms/test/profile-browser.mjs
```

Smoke integrasi memakai API hasil build, database lokal **baru** berakhiran
`_test`, JWT sintetis, dan storage fake. Jangan arahkan ke database development,
staging, production, atau dump pengguna. Setelah migration fixture diterapkan:

```sh
pnpm --filter api build
DOTENV_CONFIG_PATH=/dev/null DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:PORT/FIXTURE_test JWT_ACCESS_SECRET=SYNTHETIC_TEST_SECRET_AT_LEAST_32_CHARS node apps/cms/test/profile-integration.mjs
```

Verifikasi lokal 22 Desember 2026: typecheck/build CMS dan `git diff --check`
lulus. Seluruh `test:http`: 37 lulus, 1 kasus browser tarif existing dilewati
karena `CHROME_BIN` kosong; tujuh tes HTTP profil baru semuanya lulus. Smoke
CMS → NestJS → PostgreSQL 17 disposable lulus untuk simpan data+foto, sesi/nama
header, `/auth/me`, validasi, kegagalan bucket tanpa perubahan data, dan hapus
avatar, dengan storage simulasi. Fixture DB dibersihkan setelah pengujian.

Chrome lokal menguji pilih/preview/simpan/reload foto, satu PATCH untuk data+foto,
foto saja, batal/hapus foto, validasi, error nested, 503, hasil tidak diketahui
setelah commit, konfirmasi navigasi, akun tanpa profil penulis, serta izin/sesi.
Viewport 320, 390, 768, 1023, 1024, 1280, 1440 px dan 1280×540 tidak menunjukkan
overflow horizontal; kontrol form minimal 44 px dan navigasi keyboard lulus.
Screenshot 390/1440 ada pada direktori temp `cms-profile-artifacts` (override:
`PROFILE_BROWSER_ARTIFACTS`). Tidak ada referensi Figma untuk form ini;
belum memverifikasi lintas-browser, bucket nyata, atau deployment staging/production.

Pembaruan avatar header dan slug: Chrome memverifikasi foto tersimpan di header,
fallback inisial saat kosong/gagal dimuat, pembaruan setelah simpan/hapus,
persistensi antarrute, serta validasi/konflik/simpan/reload slug. Matriks viewport
yang sama lulus. Header/form berbagi `useCmsProfileQuery`; URL gambar tetap di
cache query dan tidak masuk cookie. Migration riwayat slug dan resolver web
diperlukan untuk menjaga URL lama. Verifikasi akhir 23 Desember 2026 selesai:
HTTP CMS kembali lulus 37/1 skip browser tarif existing; Chrome CMS/web dan SSR
redirect lulus. Smoke terpadu kini dapat dijalankan dengan `--with-web` setelah
build web: dua perubahan slug melalui CMS/API/database menghasilkan satu-hop
301 dari setiap URL lama ke profil terbaru 200, query pencarian tetap utuh,
dan konflik reserved slug tidak mengubah data. [Bukti dan batas verifikasi](../../docs/cms/05-profile-slug-verification.md).

### Notifikasi CMS

Toast memakai Vue Sonner dengan satu `Toaster` di `app/app.vue`, sehingga tetap
terlihat saat berpindah halaman. Posisi tengah atas, latar putih, border primary,
dan font mengikuti CMS. Toast hilang setelah 4,5 detik, berhenti sementara saat
diarahkan pointer/fokus, dan dapat ditutup dengan tombol **Tutup notifikasi**.
Gaya lokal berada di `app/assets/css/main.css`; tidak memakai rich colors.

Login/logout, simpan draft, publikasi/jadwal/revisi, kategori/tag, banner, media,
dan simpan margin kurs memberi toast setelah hasil aksi diterima. Kegagalan aksi
tetap mempertahankan form serta pesan detail/validasi inline. Publikasi yang
belum terverifikasi menampilkan peringatan, bukan toast sukses penuh. Gunakan
`import { toast } from 'vue-sonner'` pada penanganan aksi; jangan membuat toaster
per halaman atau toast dari background GET/refetch.

Verifikasi lokal: build/typecheck, 17 tes auth, 6 tes RMB, dan smoke Chrome
dengan backend fake lulus. Smoke memeriksa toast hasil simpan/gagal, persistensi
saat navigasi, tutup/auto-dismiss, serta posisi/warna/overflow pada 320, 390,
768, 1023, 1024, 1280, 1440 px dan 1280×540. Screenshot toast ada di
`/tmp/eth-cms-toast-artifacts/settings-{390,1440}.png`. Tidak ada referensi Figma,
pengujian lintas-browser, atau verifikasi deployment untuk perubahan ini.

Di editor isi artikel, buka **Link** untuk mengatur **Nofollow**, **Noreferrer**,
**Noopener**, dan **Sponsored** secara independen. Semua checkbox dapat dicentang
atau dilepas. Noreferrer dan Noopener tercentang sebagai nilai awal untuk tautan
baru; saat membuka tautan existing, checkbox mengikuti atribut yang tersimpan.
Sponsored menandai tautan iklan atau penempatan berbayar. Pilihan berlaku per
tautan (termasuk path internal), bertahan pada draft, revisi, dan artikel
terjadwal, serta ditampilkan kembali saat tautan diedit. Melepas semua centang
menyimpan `rel=""`; tidak ada token yang dipasang ulang. Tautan tetap memakai
`target="_blank"`. Opsi tambahan ini hanya tersedia di body artikel,
bukan editor panduan impor atau FAQ.

API yang mendukung seluruh pilihan rel ini harus tersedia sebelum CMS digunakan
untuk menerbitkan atau menyimpan artikel terjadwal. Tidak perlu migration.
API lama dapat menghapus Sponsored atau memasang ulang Noopener/Noreferrer
pada penulisan berikutnya.

- `app/layouts/auth.vue`: shell login.
- `app/layouts/dashboard.vue`: shell dashboard dan sidebar.
- `app/pages/login.vue`: UI login.
- `app/pages/articles/create.vue`: UI create artikel.
- `app/composables/useAuth.ts`: satu pintu aksi login, verifikasi sesi, dan logout.
- `app/services/api`: request Axios per domain; tidak menyimpan state UI atau cache.
- `app/composables`: hooks Vue Query, session, dan state yang dipakai halaman.
- `app/plugins/api.ts`: instance Axios browser dengan base URL `/api`.
- `app/plugins/vue-query.ts`: konfigurasi TanStack Vue Query.
- `app/middleware/auth.global.ts`: guard seluruh route dashboard.
- `server/api/auth`: endpoint server Nuxt untuk login, user aktif, dan logout.
- `server/utils/auth.ts`: secure session serta rotasi refresh token.
- `app/pages/**`: halaman placeholder lain sesuai route.
- `app/components/CmsNavigation.vue`: navigasi dari satu data source.
- `app/constants/navigation.ts`: label dan route navigasi.
- `app/assets/css/main.css`: style khusus CMS dan import fondasi `@eth/ui`.
- `../../packages/ui`: token warna dan font bersama web/CMS.

## Glosarium

Buka **Konten → Glosarium** (`/glossary`) dengan izin `CMS_ACCESS`. Cari keyword
atau judul artikel, lalu tambah, ubah, atau hapus entri. **Artikel tujuan
(opsional)** boleh dikosongkan, termasuk saat pemilih sedang memuat, kosong,
atau gagal. Daftar, form, dan konfirmasi hapus menampilkan **Belum ada artikel**
tanpa tautan palsu. Banyak keyword boleh menuju artikel yang sama. Pemilih
memakai public `GET /articles` lintas penulis, dengan pencarian judul/tag dan
pagination. Pilihan lama tetap terlihat meski hasil pencarian berubah atau
gagal. **Lepas artikel** hanya mengubah isian lokal sampai disimpan; **Batal**
tidak memutus relasi di server.

CMS memakai `GET/POST /api/cms/glossary` dan `PUT/DELETE /api/cms/glossary/:id`
melalui BFF bersesi. POST/PUT selalu mengirim `{ keyword, articleId }`, dengan
UUID artikel terbit atau `null`. PUT tidak boleh menghilangkan `articleId` atau
memakai string kosong. Respons selalu memuat `article: { id, slug, title } | null`.
Konflik keyword dan referensi artikel tampil pada field; kegagalan simpan
mempertahankan isian dan niat melepas. Jika entri sudah dihapus, daftar dimuat
ulang tanpa membuat entri pengganti. Jika hapus artikel mendapat
`ARTICLE_USED_BY_GLOSSARY`, lepas artikelnya dari keyword, pindahkan tujuan,
atau hapus keyword terkait dahulu.

```sh
pnpm --filter cms build
pnpm --filter cms typecheck
pnpm --filter cms test:glossary
CHROME_BIN=/path/to/chrome node apps/cms/test/glossary-browser.mjs
```

Tes di atas memakai upstream simulasi di loopback. Screenshot browser daftar
dan form 390/1440 disimpan di direktori temp `cms-glossary-artifacts` (override:
`GLOSSARY_BROWSER_ARTIFACTS`). Untuk smoke HTTP CMS → NestJS/PostgreSQL nyata,
siapkan database lokal **baru** berakhiran `_test` dan env privat yang menunjuk
database itu; jangan pakai development, staging, atau production:

```sh
unset DATABASE_URL JWT_ACCESS_SECRET
DOTENV_CONFIG_PATH=/path/absolut/test.env pnpm --filter api db:migrate:deploy
DOTENV_CONFIG_PATH=/path/absolut/test.env pnpm --filter api build
pnpm --filter cms build
node --env-file=/path/absolut/test.env apps/cms/test/glossary-integration.mjs
```

Gunakan migration `20261208120000_glossary_optional_article`. Smoke mematikan
scheduler, mengganti storage dengan fake, dan menutup proses lokal; hapus DB
disposable dan env setelah tes. API/CMS lama belum tentu aman setelah ada row
null. Lihat [handoff nullable](../../docs/glossary/02-cms-plan.md#handoff-cms-nullable-8-desember-2026)
untuk hasil dan batas verifikasi.

## Tarif pengiriman kargo

Menu **Konten → Tarif kargo** (`/tarif-kargo`) mengatur mode harga pengiriman
FCL, LCL, dan Air Cargo secara terpisah. Editor dapat memilih input pengunjung,
satu harga tetap, atau dropdown berisi nama pilihan dan harga. Simpan langsung
berlaku pada pembacaan publik berikutnya. Lihat
[kontrak dan rilis tarif kargo](../../docs/cargo-shipping-rates.md).

## Pengaturan margin kurs RMB

Buka menu **Kurs** (`/kurs`) dengan akun berizin `CMS_ACCESS`. Form
menampilkan kurs jual BCA CNH TT Counter, waktu sumber dan perubahan margin
dalam WIB, serta jadwal sumber read-only. Masukkan rupiah bulat per yuan (nol
valid) untuk melihat preview dari kurs bank + input margin. Sumber yang belum
tersedia atau kedaluwarsa tidak menghalangi penyimpanan, tetapi kurs tersebut
tidak bisa dipakai untuk estimasi publik.

Browser memakai `GET/PATCH /api/cms/rmb-rate`; BFF meneruskannya ke API NestJS
melalui sesi CMS. Jika versi sudah berubah atau hasil simpan belum bisa
dikonfirmasi, pilih **Muat ulang versi server**. Input dipertahankan; tinjau
margin tersimpan sebelum memilih **Simpan margin** lagi. Saat simpan berhasil,
nilai margin tersimpan diperbarui dan toast mengonfirmasi hasil simpan. Penyimpanan tidak
memanggil provider. Public GET `/rmb-rate` membaca margin baru pada request
berikutnya jika sumber tersedia.

```sh
pnpm --filter cms build
pnpm --filter cms test:rmb-rate
CHROME_BIN=/path/to/chrome node apps/cms/test/rmb-rate-browser.mjs
```

Kedua pengujian memakai backend fake di loopback. Browser smoke opsional
membutuhkan Chrome/Chromium dan menulis screenshot 390/1440 ke direktori temp
`cms-rmb-rate-artifacts` (override: `RMB_BROWSER_ARTIFACTS`). Bukti dan
keterbatasan verifikasi ada di [handoff RMB CMS](../../docs/rmb-rate/02-cms-plan.md#7-handoff).

## CTA sidebar artikel global

Buka **Konten → CTA Sidebar Artikel** (`/articles/sidebar-cta`). Satu pengaturan
berlaku untuk semua artikel dalam environment ini, terpisah dari banner isi
artikel, form artikel, dan draft. Respons CMS yang sah dengan versi `0` dan
gambar `null` ditampilkan sebagai **Belum dikonfigurasi**. Jika pembacaan gagal
atau respons tidak valid, muat ulang; form tidak mengasumsikan versi `0`.

Pilih satu JPEG, PNG, atau WebP nonkosong (maksimal 5 MiB) dan isi teks alternatif.
Pratinjau lokal mempertahankan rasio gambar dan hanya diunggah saat **Simpan
perubahan**. Setelah simpan pertama, file boleh tidak dikirim untuk mempertahankan
gambar. Tombol **Pilih file** menampilkan nama file yang dipilih di sebelahnya.
Ikon tong sampah di kanan membatalkan pilihan lokal, bukan menghapus gambar
tersimpan. Link opsional dan selalu dibuka di tab baru pada web, tanpa pilihan
tab di CMS. Tanpa link, CTA hanya gambar. Pratinjau tidak membuka link.

Axios memakai `GET` dan `PUT /api/cms/article-sidebar-cta`. BFF meneruskan ke
path tetap `/cms/article-sidebar-cta` dengan token sesi server dan `no-store`.
PUT mengirim multipart berikut, masing-masing maksimal sekali:

| Field | Isi |
| --- | --- |
| `version` | Versi terakhir yang ditinjau, sebagai string desimal. |
| `imageAlt` | Teks alternatif setelah trim, 1–300 karakter. |
| `linkUrl` | URL HTTP(S) atau path internal setelah trim, maksimal 2048 karakter; `""` untuk melepas link. |
| `openInNewTab` | Otomatis `"true"` jika link terisi, `"false"` jika kosong. |
| `image` | File; wajib untuk simpan pertama, opsional setelahnya. |

Batas total BFF tetap **6 MiB** untuk CTA (header dan stream, termasuk chunked),
berbeda dari **11 MiB** untuk dua route banner isi artikel. Error API untuk file
di atas 5 MiB berbeda dari error BFF untuk total multipart. Profil dan aset
artikel tetap 6 MiB; JSON artikel tetap 4 MiB.

Jika terjadi konflik versi, form mempertahankan isian dan memperlihatkan hasil
GET server terpisah. Pilih **Pakai versi server** dan konfirmasi untuk membuang
isian lokal, atau **Pertahankan isian saya** untuk meninjau pratinjau dengan
baseline baru (tanpa file lokal, gambar mengikuti baseline baru). Tidak ada PUT
sampai editor menekan **Simpan perubahan** lagi. Pada hasil ambigu, pilih
**Periksa pengaturan tersimpan** dahulu; GET tidak menyimpan ulang dan tidak
mengonfirmasi keberhasilan PUT. Form memperingatkan editor saat meninggalkan
perubahan lokal dan menahan navigasi saat menyimpan.

```sh
pnpm --filter cms typecheck
pnpm --filter cms build
pnpm --filter cms test:http
CHROME_BIN=/path/to/chrome node apps/cms/test/sidebar-cta-browser.mjs
CHROME_BIN=/path/to/chrome node apps/cms/test/banner-browser.mjs
CHROME_BIN=/path/to/chrome node apps/cms/test/article-revision-browser.mjs
git diff --check
```

Fixture memakai Nitro hasil build dan API loopback sintetis. Smoke CTA menyimpan
screenshot form dan review konflik 390/1440 ke direktori temp
`cms-sidebar-cta-artifacts` (override `SIDEBAR_CTA_BROWSER_ARTIFACTS`). Matriks:
320, 390, 768, 1023, 1024, 1280, 1440 px dan 1280×540. Tidak ada frame Figma
untuk halaman ini; pembandingnya shell CMS existing.

Urutan rilis: migration `20261224120000_article_sidebar_cta_settings` → API →
CMS → konfigurasi awal → integrasi web publik. Menyimpan di CMS belum mengubah
gambar situs publik. Lihat [kontrak API](../api/README.md#cta-sidebar-artikel-global).

## Status UI create artikel

### Gambar mobile dan link tujuan untuk banner artikel

Gambar mobile opsional tersedia di **Buat banner**, **Edit banner**, dan
**+ Tambah banner** dari editor artikel. Pilih JPEG, PNG, atau WebP yang tidak
kosong (maksimal 5 MiB per file). File baru dipratinjau lokal dan hanya diunggah
saat simpan. Isi alt untuk gambar mobile baru atau untuk memperbarui alt yang
sudah tersimpan. Alt di-trim, maksimal 300 karakter, dan bukan teks overlay.

Pada halaman Buat/Edit, tombol **Desktop** dan **Mobile** memilih pratinjau tanpa
bergantung pada lebar CMS. Pratinjau mobile hanya memuat gambar tanpa crop, atau
keterangan fallback jika kosong. Edit berlaku untuk semua artikel pemakai banner.
**Hapus gambar mobile** menandai pelepasan saat simpan; **Batal hapus**
mengembalikan layar sebelumnya. Membatalkan penggantian mengembalikan gambar
tersimpan dan alt sebelum penggantian. Daftar menandai banner dengan gambar
mobile; editor memilih banner baru dari respons server. Artikel dan draft tetap
menyimpan `bannerId`, bukan file atau URL preview.

Input **Link tujuan (opsional)** tersedia pada ketiga alur yang sama. Gunakan
URL HTTP(S) dengan hostname atau path internal berawalan satu `/`, termasuk
query dan fragment, maksimal 2.048 karakter Unicode setelah trim. CMS tidak
membuka atau mengambil URL untuk memvalidasinya. Pratinjau tidak interaktif.

- `POST /api/cms/banners`: multipart `title`, `description`, `image`, dan
  opsional pasangan `mobileImage` + `mobileImageAlt` serta `linkUrl` jika terisi.
- `PUT /api/cms/banners/:id`: multipart `title`, `description`, serta hanya
  perubahan gambar/alt/link. Link yang tidak berubah tidak dikirim, termasuk
  saat `linkUrl` tidak tersedia pada respons lama. Untuk menghapus override
  yang tersimpan, kirim `linkUrl` sebagai string kosong. Perubahan link saja
  tidak mengirim file. Alt saja berlaku bila sudah ada gambar mobile.
  Penghapusan mengirim `removeMobileImage=true` tanpa file atau alt mobile.
- Hanya dua route banner itu menerima multipart total 11 MiB, termasuk chunked.
  Profil dan upload aset artikel tetap 6 MiB, JSON artikel tetap 4 MiB. `413`
  per file dari API muncul di field terkait; `413` BFF memakai pesan total upload.

Jika gagal, isian dan file dipertahankan. Jika hasil belum pasti, **Periksa
banner tersimpan** membaca versi server dan menampilkan link tersimpan sebagai
teks biasa untuk dibandingkan, tanpa menimpa isian atau file lokal. Untuk create,
cocokkan hasil dengan teliti: judul/deskripsi bukan identitas unik. Penyimpanan
ulang perlu tindakan eksplisit; tidak ada retry otomatis. Respons lama yang
tidak mengonfirmasi perubahan mobile atau nilai link yang dikirim eksplisit
tidak dianggap sukses. Setelah penghapusan link, respons harus memuat `linkUrl: null`.

```sh
pnpm --filter cms typecheck
pnpm --filter cms build
CHROME_BIN= pnpm --filter cms test:http
CHROME_BIN=/path/to/chrome node apps/cms/test/banner-browser.mjs
```

Tes memakai API simulasi di loopback; screenshot Chrome tersimpan di direktori
temp `cms-banner-artifacts` (override `BANNER_BROWSER_ARTIFACTS`). Rilis berurutan:
migration `20261223120000_add_article_banner_mobile_image` → API dengan kontrak
mobile → CMS → web. Di web, target penggunaan gambar adalah di bawah 1024 px,
tanpa CTA tambahan; bila tidak ada gambar mobile, tampilan lama dipertahankan.
Rendering dan verifikasi web publik tidak termasuk dalam perubahan CMS ini.

Urutan rilis link: migration `20261224130000_add_article_banner_link_url` → API
→ CMS → web. Tidak ada toggle tab baru atau nofollow pada formulir banner.
Pada tahap web, gunakan link untuk tombol desktop **Konsultasi Gratis**, gambar
mobile bila tersedia, dan tombol fallback. Tanpa override, tombol tetap menuju
WhatsApp bawaan dan gambar mobile tidak dapat diklik. Semua tautan CTA banner
harus memakai `target="_blank"` dan `rel="nofollow noopener noreferrer"`,
termasuk WhatsApp bawaan. Buktikan atribut pada HTML SSR mentah dan perilaku
klik di browser pada tahap web; fitur publik belum aktif dari integrasi CMS ini.

### FAQ per artikel

Panel **FAQ Artikel** berada setelah editor isi pada create, edit, dan draft.
Aktifkan **Tampilkan FAQ**, isi subjudul, lalu tambah dan urutkan
pertanyaan dengan **Naik** / **Turun**. Jawaban mendukung tebal, miring, daftar,
tautan, undo/redo; media tidak didukung dan tempelan berformat menjadi teks biasa.
Menonaktifkan FAQ mempertahankan isian sementara di form, tetapi mengirim
`faq: null` saat disimpan. FAQ aktif mengirim seluruh objek dalam urutan tampil.
Deskripsi opsional; kosongkan untuk menghapus deskripsi yang sudah tersimpan
tanpa menghapus FAQ, subjudul, atau Q&A.

Draft boleh belum lengkap. Untuk revisi lama tanpa field `faq`, CMS mencoba
memuat detail artikel asal. Jika tidak tersedia, simpan draft tanpa mengirim
`faq`; publish ditahan sampai editor berhasil meninjau FAQ atau menetapkan
penggantinya. Draft dengan HTML di luar format menampilkan sumber sebagai teks
dan tidak menggantinya tanpa konfirmasi. Preview FAQ memakai elemen Vue dari
schema editor, bukan HTML mentah. Batas 10.000 karakter dihitung pada HTML yang
dikirim, tanpa atribut tautan yang akan ditambahkan kembali oleh API. Batas JSON
gabungan 4 MiB memiliki pesan tersendiri, terpisah dari batas upload gambar.

Verifikasi lokal dengan build CMS dan API simulasi: `pnpm --filter cms typecheck`,
`pnpm --filter cms build`, `pnpm --filter cms test:auth` (15 tes, termasuk proxy
FAQ dan JSON 413), serta `git diff --check` lulus. Browser Chrome menguji
create/edit, reorder, error nested, hapus section, revisi, draft legacy, draft
HTML mentah, tautan, batas respons yang lebih panjang dari input, dan jadwal.
Matriks 320, 390, 768, 1023, 1024, 1280, 1440 px serta 1280×540 tidak menunjukkan
overflow horizontal pada form, dialog tautan, dan preview. Screenshot lokal ada
di `/tmp/cms-faq-artifacts/`. Tidak ada referensi Figma form pada tugas ini;
pemeriksaan bukan validasi pixel-accurate atau pengujian lintas-browser.

Lihat [handoff FAQ ke web](../../docs/article-cms/04-faq-cms-plan.md#handoff-cms-ke-web).
Implementasi CMS tidak menampilkan FAQ di website publik.

`/articles/create` menyediakan input judul, slug otomatis yang dapat dikoreksi,
ringkasan, pratinjau sampul lokal, teks alternatif, isi artikel, poin utama,
pengelompokan dari API, dan pratinjau artikel. Kategori/tag baru langsung disimpan
melalui API; banner existing dapat dipilih atau banner baru dibuat bersama
gambarnya. Isi artikel memakai Tiptap terbatas pada paragraf, H2, H3, bold,
italic, line break, dan gambar dengan alt text.
Form bisa menyimpan draft. Tombol terbitkan
memvalidasi form, mengunggah cover/body, mengganti gambar lokal dengan media ID,
menerbitkan artikel, lalu memverifikasi hasil melalui public read API. Upload yang
sudah berhasil disimpan selama halaman tetap terbuka agar retry tidak mengulang
file yang sama.

Untuk artikel baru (termasuk draft baru), pilih **Jadwalkan** pada **Waktu terbit**,
isi tanggal dan jam dalam **WIB**, lalu klik **Jadwalkan artikel**. Upload dan
validasi dilakukan saat itu juga. Form tidak memilih waktu terbit secara otomatis;
pilih **Terbitkan sekarang** atau **Jadwalkan**, lalu periksa ringkasan terakhir
sebelum mengonfirmasi. Setelah artikel baru berhasil dijadwalkan, CMS langsung
membuka halaman edit artikel tersebut. Daftar CMS menampilkan label **Terjadwal**
dan jam tayang. Sebelum tayang, jadwal dapat dibatalkan dengan menghapus artikel
terjadwal. Editor tidak bisa menjadwalkan ulang artikel yang sudah tayang atau
menjadwalkan draft revisi.
Editor tidak perlu tetap membuka CMS agar artikel tayang.

Untuk mengubah artikel **Terjadwal**, pilih **Ubah** dari kartu mobile atau tabel
desktop. Form memuat detail privat menurut ID dan menampilkan jadwal dalam WIB.
Simpan isi saja atau pilih waktu tayang baru, lalu periksa judul, slug, dan jam
tayang sebelum memilih **Simpan, tetap terjadwal**. Detail publik tetap tidak
tersedia sebelum waktunya. Jika artikel mulai tayang saat form terbuka, CMS
memuat ulang status dan mempertahankan perubahan isi yang belum disimpan. Jadwal
tidak bisa diubah lagi; pilih **Simpan perubahan** untuk menyimpan isi saja.

Untuk artikel **Terbit**, pilih **Ubah** untuk mulai atau melanjutkan draft
**Revisi**. URL edit lama menampilkan **Mulai/lanjutkan revisi**, bukan form
simpan langsung. **Simpan sebagai draft** tidak mengubah artikel publik. Pilih
**Terbitkan revisi** untuk mengganti versi publik dan menyelesaikan draft, tanpa
mengubah slug atau jadwal tayang. Jika draft berubah di tab lain, salin perubahan
lokal sebelum memilih **Muat ulang versi server**. Jika artikel publik berubah
setelah draft dibuat, tinjau versi publik terbaru dan salin pekerjaan sebelum
menghapus draft lama secara eksplisit. Lihat [handoff revisi CMS](../../docs/cms/04-published-revision-plan.md).

Sidebar dan header berasal dari `app/layouts/dashboard.vue` untuk seluruh
halaman dashboard; halaman manajemen yang belum terhubung tetap placeholder.

Menu **Media** (`/media`) menampilkan cover, gambar isi artikel, dan ilustrasi
banner yang tercatat di `MediaAsset`. Galeri menyediakan pratinjau, filter jenis,
dan pagination. Upload JPEG, PNG, atau WebP (maksimal 5 MB) untuk cover dan isi
artikel bisa dilakukan dari Media; ilustrasi tetap diunggah dari menu Banner.
Klik kartu untuk membuka pratinjau besar dan melihat ID aset.
**Hapus permanen** menghapus aset dari database dan objek aktif di Spaces setelah
konfirmasi. Aset yang masih dipakai oleh artikel (termasuk yang terjadwal), draft,
atau banner tidak bisa dihapus. Aset yang sebelumnya diarsipkan masih bisa dibuka
melalui **Lihat arsip**, lalu dihapus atau dipulihkan. File Spaces tanpa catatan
database tidak muncul di galeri. Pemilihan aset dari editor dan koleksi belum tersedia.

Tidak ada pembersihan otomatis. Jika publikasi dibatalkan setelah upload, aset
bisa dihapus satu per satu dari Media. Penghapusan tidak membersihkan cache CDN
atau versi historis bucket. Periksa pemakaian URL di luar CMS sebelum menghapus.

Provision user dilakukan di API/database, bukan dari CMS. User harus memiliki
permission `CMS_ACCESS`. Nilai secret tidak boleh masuk repository atau log.
