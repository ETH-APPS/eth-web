# Deployment CMS, API, dan database

**Routing 6 Desember 2026:** kedua hostname CMS menuju container langsung
melalui Named Tunnel; Caddy sudah dihentikan dan noindex berasal dari aplikasi.
HTTPS login/health/aset dan 401 tanpa sesi lulus setelah cutover. Bagian Caddy di
bawah adalah riwayat bootstrap; routing saat ini ada pada
[catatan cutover](../deployment/direct-tunnel-cutover-plan.md).

**Status terbaru, 1 Desember 2026:** bootstrap launcher VM telah selesai dan
operator mengonfirmasi promosi `dev` → `staging` → `main` semalam berhasil tanpa
masalah. Satu workflow per environment menjalankan CMS/API dahulu, lalu web,
dengan helper dan Compose dari exact SHA rilis. Production bersumber dari `main`
dan mempromosikan artifact CMS/API yang telah diuji di staging.

Gunakan [arsip deployment](../deployment/history.md) untuk source rilis PR
#9/#10, bukti operator, serta snapshot runtime, dan [alur rilis terpadu](../deployment/release-flow.md)
untuk prosedur aktif. Pemasangan launcher tidak diulang pada PR rutin. Backup
PostgreSQL 17 pernah diuji restore terpisah; penerimaan sesi/konten production,
migrasi artikel lama, dan backup berkelanjutan tetap mengikuti bukti khususnya.
Keberhasilan pipeline tidak otomatis menutup seluruh checklist tersebut.

Pengembangan rutin dilakukan di `dev`; review, approval, dan merge promosi PR
dilakukan pengguna di GitHub. Checkpoint 29–30 November di bawah menyimpan
**riwayat** sebelum launcher, bukan instruksi rilis terbaru.

Rencana dan catatan operasional. Disepakati 27 November 2026; status diperbarui
29 November 2026 berdasarkan log Actions, output VM, dan screenshot operator.
Ikuti [fase CMS](00-phases.md) serta [operasional existing](../../deploy/README.md).
Rilis CMS dijalankan setelah login/create lokal lulus. Perubahan VM, DNS, secret,
atau helper root-owned tetap merupakan pekerjaan fase deployment tersendiri.

## Riwayat 29 November: kondisi existing dan batas rilis

- `apps/web` berjalan melalui Cloudflare Named Tunnel → Caddy → web Nitro.
- Workflow `deploy.yml` dipicu setiap push `main`; helper existing fetch
  `origin/main` terbaru, membangun web, lalu mengganti hanya container web.
- Staging dan production CMS/API sekarang menjalankan exact release
  `9b1e7890550c509ab1bc959987220523197f8c5a` dengan image API/CMS bertag
  `9b1e7890550c`; PostgreSQL masing-masing project healthy. Helper production
  memakai ulang artifact yang aktif di staging, tanpa build ulang.
- Kedua hostname CMS memiliki route Caddy/tunnel dan HTTPS health/login
  HTTP 200 dengan `noindex, nofollow`. Tanpa sesi, auth/me dan banner CMS
  mengembalikan 401. Health web apex/`www` tetap berhasil.
- Akun staging sudah diuji login browser, create banner, dan publish artikel.
  Akun production Baariq Ayumi sudah diprovisi dengan `CMS_ACCESS` dan profil
  penulis; login API dan pembacaan CMS terproteksi lulus. Login browser serta
  upload/create production belum dilaporkan. `api.ethcargoindo.com` tetap milik
  layanan sebelumnya.
- Helper/Compose/sudoers/env root-owned di VM tidak otomatis diperbarui oleh push.
  Kondisi VM pada docs existing berasal dari output operator; cek ulang saat
  fase deployment, bukan menganggap snapshot tersebut masih pasti berlaku.

Rilis pertama memasang CMS dan backend; web publik tetap memakai katalog lokal.
Integrasi artikel web menjadi Fase 6 setelah penerimaan CMS/API production;
source rilis web disesuaikan dengan perpindahan pipeline yang disepakati. Tidak menjalankan migrasi tujuh artikel sebagai prasyarat rilis CMS pertama.

## Riwayat 29 November: NEXT setelah perbaikan egress

**Checkpoint terbaru: provisioning CMS production berhasil pada 29 November 2026.**
Perbaikan egress, sinkronisasi web main, staging, bootstrap production, route
Caddy/tunnel, HTTPS, serta akses API akun admin sudah tercapai. Fase 5 belum
selesai karena uji browser/sesi dan konten production belum lengkap.

| Bagian | Snapshot terverifikasi |
| --- | --- |
| Release staging dan prod | `9b1e7890550c509ab1bc959987220523197f8c5a` |
| Workflow staging | [Run 46264052179 — success](https://github.com/ETH-APPS/eth-web/actions/runs/46264052179) |
| Workflow production | [Run 46265438329 — success](https://github.com/ETH-APPS/eth-web/actions/runs/46265438329), selesai 13:04:02 UTC |
| Source web existing | `main`; baseline aplikasi `90c7528`, tambahan registrasi workflow saja pada `9c53e1a` dengan `[skip ci]` |
| Utility provisioning | `2e14e643de594e86bb7d47745fa5d5ac1433d5c1`, terpisah dari SHA artifact aplikasi |
| Account production | Baariq Ayumi, `CMS_ACCESS`, profil penulis, `loginApi: OK`, `cmsAccess: OK` |

Urutan pekerjaan berikutnya:

1. **Uji browser production.** Login di `https://cms.ethcargoindo.com/login`,
   refresh halaman, logout, lalu pastikan akses terproteksi meminta login lagi.
   Login API utility belum membuktikan sesi cookie BFF Nuxt.
2. **Backup setelah provisioning.** Dump bootstrap yang tercatat dibuat sebelum
   migration dan sebelum akun production ada. Buat backup terbaru dan uji restore
   ke database sementara; tetapkan salinan di luar VM, jadwal, serta retensi.
3. **Uji konten production yang disetujui.** Verifikasi upload dengan prefix
   `articles/production`, create, serta read API lengkap. Jangan membuat artikel
   dummy yang tidak ingin disimpan karena MVP belum menyediakan delete.
4. **Lengkapi penerimaan sesi/kegagalan.** Cookie dan isolasi antar-host,
   penolakan user tanpa `CMS_ACCESS`, serta rollback nyata masih perlu dicatat.
   Cloudflare Access staging tetap ditunda sesuai keputusan operator.
5. **Siapkan web staging dan transisi branch rilis.** CMS/API sekarang memakai
   `prod`; web memakai `main`. Usulan penyatuan ke `main` dan jalur web staging
   dicatat di [rencana web staging](../web-staging-plan.md). Integrasi artikel
   web dan migrasi tujuh artikel tetap masuk Fase 6.

Detail source/artifact, env, backup/manifest, Caddy/tunnel, command utility,
troubleshooting, dan batas verifikasi ada di
[runbook production](../deployment/cms-production.md). Operator tetap menjalankan
satu operasi VM per giliran; agent tidak mengambil akses SSH.

## Checkpoint production setelah provisioning — 29 November 2026

Bootstrap telah memverifikasi file root-owned dan env terpisah, backup sebelum
migration, penerapan migration, serta API/CMS healthy. Image ID produksi sama
persis dengan staging. Log helper mengonfirmasi web/gateway/tunnel dan aplikasi
staging tidak diganti oleh deploy CMS production. Detail backup/manifest serta
ketiga image ID tersimpan di [runbook](../deployment/cms-production.md).

Caddy aktif di `/opt/eth-web/deploy/Caddyfile` mempunyai route staging dan
production sebelum catch-all web. Operator menulis kandidat dengan mempertahankan
inode bind mount, memvalidasi file aktif, lalu reload `SIGUSR1` pada 13:18:46 UTC.
Snapshot sebelum penambahan production tersimpan di
`/etc/eth-cms/production/Caddyfile.before-production`. Screenshot berikutnya
mengonfirmasi Published application route `cms.ethcargoindo.com` dan CNAME ke
`8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com` berhasil dibuat.

| Pemeriksaan HTTPS | Hasil |
| --- | --- |
| Production `/api/health` | 200, `status: ok`, `noindex, nofollow` |
| Production `/login` | 200 HTML, `noindex, nofollow` |
| Production `/api/auth/me` tanpa sesi | 401, `noindex, nofollow` |
| Production `/api/cms/banners` tanpa sesi | 401, `noindex, nofollow` |
| Health staging | 200/status ok, `noindex, nofollow` |
| Health apex dan `www` | 200/status ok; `www` redirect ke apex |

Percobaan provisioning pertama lolos checksum tetapi berhenti pada guard panjang
password sebelum database diakses. Operator mengulang input tersembunyi 8–128
karakter; utility kemudian selesai dengan hasil berikut:

| Field output utility | Nilai terverifikasi |
| --- | --- |
| `name` | Baariq Ayumi |
| `permissions` | `CMS_ACCESS` |
| `authorSlug` | `author-a1c9a905-ba09-41ed-a0f6-b20175884ca7` |
| `loginApi` | `OK` |
| `cmsAccess` | `OK` |

Utility memeriksa akun existing, menggunakan register/login API, meng-upsert grant
CMS dan profil secara transaksional, lalu memeriksa `/auth/me` dan membaca
`/cms/banners`. Sesi verifikasi dicabut saat utility selesai. Tidak ada akun/sesi
staging yang disalin. Password, token, hash password, dan nilai env tidak ditulis
ke docs. Pengujian ini tidak membuat banner/artikel dan bukan login browser.

## Riwayat 29 November: target layanan dan isolasi environment

| Bagian | Staging | Production |
| --- | --- | --- |
| Branch release CMS/API | `staging` | `prod`; web existing masih `main` |
| CMS hostname | `cms-staging.ethcargoindo.com` | `cms.ethcargoindo.com` |
| Compose project | `eth-cms-staging` | `eth-cms-production` |
| Service aplikasi | `cms`, `api` | `cms`, `api` |
| Service database | `postgres` + volume staging | `postgres` + volume production |
| Database | `eth_apps_staging` | `eth_apps_production` |
| Spaces prefix | `articles/staging` | `articles/production` |
| CMS origin config | HTTPS hostname staging | HTTPS hostname production |
| Secret sesi/JWT/database | Nilai khusus staging | Nilai khusus production |

Satu VM boleh menjalankan kedua project. Setiap project memiliki network internal
sendiri untuk CMS → API → PostgreSQL. CMS juga tersambung ke network gateway
existing dengan alias unik `cms-staging` atau `cms-production`; nama service yang
sama tidak boleh menyebabkan DNS ambigu di network bersama. API/database tidak
dipublikasikan ke internet atau ke network gateway bersama.

Definisi Compose yang diperbaiki menambahkan bridge `egress` khusus API agar
NestJS dapat melakukan DNS/HTTPS keluar ke Spaces. API tetap berada di network
internal untuk PostgreSQL dan CMS; PostgreSQL/migration tetap hanya internal.
Tidak ada port API/database yang dipublikasikan. Salinan Compose VM sudah
dipasang; keanggotaan network, DNS/HTTPS Spaces, dan upload banner setelah
recreate `e16d74a` sudah dikonfirmasi operator.

```text
cms-staging.ethcargoindo.com → Named Tunnel → Caddy → cms-staging:3000
                                               → API internal → DB staging
cms.ethcargoindo.com         → Named Tunnel → Caddy → cms-production:3000
                                               → API internal → DB production
ethcargoindo.com / www       → jalur web existing
```

CMS memakai Nitro/Node untuk sesi dan adapter API. Browser hanya mengakses origin
CMS; upstream API memakai `http://api:3001` pada network environment masing-masing.
Spaces tetap outbound dari NestJS. TLS publik ditangani Cloudflare; cookie Secure
tetap aktif karena browser menggunakan HTTPS.

## Health check CMS dan API

[Docker Compose CMS](../../deploy/compose/apps.compose.yaml) memakai dua pemeriksaan
terpisah untuk setiap environment.

| Service | Pemeriksaan dari dalam container | Arti HTTP 200 |
| --- | --- | --- |
| `cms` | `GET http://127.0.0.1:3000/api/health` | Nitro bisa merespons tanpa login dan tanpa memanggil API, database, atau Spaces. |
| `api` | `GET http://127.0.0.1:3001/health` | NestJS siap menerima request dan Prisma berhasil menjalankan `SELECT 1` di PostgreSQL. |

Saat stack pertama dijalankan, `migrate` menunggu PostgreSQL berstatus sehat,
`api` menunggu migrasi selesai dengan sukses, lalu `cms` menunggu status sehat
dari `api`. Health check CMS tetap dipakai Docker setelah startup. Karena itu,
memindahkan atau menghapus `/api/health` perlu disertai pembaruan pemeriksaan
di Compose.

Jika CMS merespons `502 API unavailable` saat login atau mengambil artikel,
cek log startup `api` dan `GET /health` terlebih dahulu. Jika API sehat, periksa
apakah `NUXT_API_BASE_URL` di container CMS mengarah ke `http://api:3001` pada
network internal. HTTP 200 dari `/api/health` hanya mengonfirmasi Nitro hidup,
jadi verifikasi login dan artikel tetap dilakukan saat smoke test rilis.

## Status staging — 28–29 November 2026

Checklist ini mencatat bukti aktual yang sudah dilaporkan operator. Checklist
utama di bawah tetap belum dicentang jika satu butir mencakup pekerjaan staging
dan production yang belum seluruhnya selesai.

- [x] Ruang VM dipulihkan dari 14 GB menjadi 68 GB kosong; penggunaan turun ke
  28% dan Docker build cache menjadi 0 B. Tidak ada volume aplikasi yang dihapus.
- [x] Runner `eth-apps-production` aktif. Gateway existing berstatus healthy,
  Named Tunnel running, dan network `eth-web_default` aktif. Checkout
  `/opt/eth-web` tertinggal dari remote dan sengaja tidak dipakai sebagai sumber
  build CMS.
- [x] `/etc/eth-cms/staging` adalah `root:root` mode `0700`. `postgres.env`,
  `api.env`, dan `cms.env` adalah `root:root` mode `0600`; nama variabel lengkap
  sudah diverifikasi tanpa menampilkan nilainya. Prefix Spaces staging adalah
  `articles/staging`.
- [x] Kandidat awal tervalidasi pada commit `64a649c` di remote branch
  `codex/article-cms-plan`. CMS type-check/build, API lint/build/type-check,
  seluruh 58 tes E2E, pemeriksaan Dockerfile, dan `git diff --check` lulus.
- [x] Persiapan di atas tidak mengganti atau membuat ulang web, gateway, tunnel,
  Caddy, volume, DNS, maupun container production.
- [x] Workflow, helper no-argument, serta sudoers staging sudah tersedia di
  repository. Helper menerima exact SHA melalui stdin, memakai project/lock/
  worktree staging, dan memeriksa ID container production tetap sama.
- [x] Audit automation lokal lulus: `bash -n`, parsing workflow YAML,
  `visudo -cf`, validasi Compose, dan `git diff --check`. Edge case bootstrap
  tanpa container API/CMS existing sudah ditangani.
- [x] Perubahan UI CMS pada commit `e21b9b8` sudah diverifikasi ulang dengan
  type-check dan production build yang lulus.
- [x] Commit kandidat `17c772d4ad77d77f315f454f05af3dc0e9845d8c`
  berhasil di-fetch ke VM. Helper, Compose, dan sudoers dari exact commit tersebut
  sudah dipasang root-owned dengan mode `0755`, `0644`, dan `0440`.
- [x] Salinan aktif di VM lulus `bash -n`, `visudo -cf`, dan `docker compose
  config --quiet`. Sesudah pemasangan, web serta gateway production tetap healthy
  dan Named Tunnel tetap running; belum ada container staging yang dijalankan.
- [x] Branch release `staging` dibuat dari commit `4706b80`. Push awal tidak
  mengirim job ke runner karena commit terakhir hanya mengubah dokumentasi dan
  tidak cocok dengan filter `paths`; tidak ada container yang dibuat.
- [x] Filter workflow yang diperluas sudah dipromosikan ke branch `staging` pada
  commit `fb191402199102d8325778c3400dafae9d776d8c`; runner menerima job tersebut.
- [x] Percobaan deploy pertama berhasil membangun image API, migration, dan CMS
  dari exact commit serta membuat PostgreSQL staging sehat. Migration berhenti
  sebelum membuat `_prisma_migrations`: Corepack mendapat `EACCES` saat user
  `node` membaca `/repo/apps/api/.corepack.env`. API/CMS belum dimulai dan helper
  belum mencapai application swap; Caddy, tunnel, DNS, dan Access tidak diubah.
- [x] Log run kedua untuk commit `a81bc0b` menunjukkan image API berhasil dibangun,
  tetapi build image migration gagal pada `chown node:node .corepack.env` karena
  file tersebut tidak ada. Migration belum dijalankan pada percobaan ini.
- [x] Perbaikan lokal mengatur izin baca/traversal source image migration untuk
  user `node` dan menjalankan Prisma CLI terpasang langsung melalui Node, tanpa
  Corepack atau cache package manager milik root. Build image ARM64, migration
  ke PostgreSQL 17 sementara, serta pengulangan dengan hasil `No pending migrations
  to apply` lulus. API lint/build/type-check dan seluruh 58 tes E2E lulus dengan
  database test sementara. Pengujian lokal memakai ARM64; bukti deployment VM
  AMD64 dicatat pada butir berikutnya.
- [x] Commit `2b85ebeb9c8d650147f2eb10d50cad39ee93c7ce` dipromosikan ke
  `staging`. Log deploy VM AMD64 menunjukkan ketiga image dengan tag
  `2b85ebeb9c8d` berhasil dibangun; keempat migration diterapkan ke database
  `eth_apps_staging`. API dan CMS lolos healthcheck. Helper berakhir dengan
  `successfully deployed` serta ID web production, gateway, dan tunnel tetap sama.
- [x] Gateway dapat mengakses `http://cms-staging:3000/api/health` dengan respons
  `{"status":"ok"}`. Bind mount Caddy dikonfirmasi berasal dari
  `/opt/eth-web/deploy/Caddyfile`; backup ada di `Caddyfile.before-cms-staging`
  pada direktori yang sama. Kandidat dan file aktif lulus `caddy validate`, lalu
  konfigurasi diterapkan melalui `SIGUSR1` tanpa membuat ulang container.
- [x] Caddy lokal dengan header `Host: cms-staging.ethcargoindo.com` merespons
  `/api/health` dengan HTTP 200, `X-Robots-Tag: noindex, nofollow`, dan body
  `{"status":"ok"}`. Healthcheck publik apex dan `www` tetap mengembalikan
  `{"status":"ok"}` setelah reload.
- [x] Operator menunda Cloudflare Access pada 29 November karena role akun tidak
  mengizinkan akses pengaturan Access. Staging sementara memakai login/permission
  CMS existing dan header `noindex`; ini bukan pembatasan akses jaringan ke tim
  internal. Pada saat keputusan ini dibuat, login/permission deployment belum
  diuji; hasil provisioning dan login berikutnya dicatat di bawah.
- [x] Screenshot operator mengonfirmasi Published application route hostname
  staging berhasil ditambahkan dan CNAME otomatis dibuat ke
  `8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com` untuk tunnel `ethcargo`.
- [x] Pemeriksaan HTTPS publik agent pada 29 November mengonfirmasi `/api/health`
  HTTP 200 dengan body `{"status":"ok"}` dan `/login` HTTP 200 bertipe HTML.
  Keduanya mengirim `X-Robots-Tag: noindex, nofollow`. Healthcheck apex dan `www`
  tetap HTTP 200 dengan status `ok`; `www` berakhir di apex. Ini belum merupakan
  pengujian login dengan akun atau alur create artikel.
- [x] Operator melaporkan command provisioning berhasil pada 29 November. Akun
  uji `admin.staging@ethcargoindo.com`, nama Admin ETH Cargo, dibuat melalui
  register API dengan password acak, lalu mendapat `CMS_ACCESS` dan profil
  `admin-eth-cargo-staging`. Command memverifikasi login API beserta permission/
  profil dan mencabut refresh token sesi pengujiannya. Password hanya ditampilkan
  pada terminal operator dan tidak dicatat di repository. Pemeriksaan sebelum
  provisioning menghasilkan 0 user, 0 grant CMS, serta 0 profil penulis.
- [x] Operator melaporkan berhasil login ke CMS staging melalui browser HTTPS
  pada 29 November. Ini menambah bukti login UI di luar verifikasi login API
  pada command provisioning; hasil refresh, logout, dan kasus penolakan akses
  belum dilaporkan.
- [ ] Uji persistensi sesi setelah refresh, logout, akses langsung setelah logout,
  akun tanpa permission, upload, create, serta public read API dengan prefix
  Spaces staging. Keberhasilan login belum membuktikan keseluruhan alur rilis.
- [x] Hambatan upload banner ditemukan setelah login: request
  `54c3da9f-f41c-4f97-adeb-0bfb37c03ad3` pada 29 November pukul 08:12:30 UTC
  mengembalikan 500 dengan error DNS Spaces. Setelah API dihubungkan manual ke
  bridge egress, operator melaporkan create banner sudah berhasil. Ini belum
  membuktikan upload cover/body atau publish artikel lengkap.
- [x] Operator mengambil Compose exact commit `c942e67`, checksum SHA-256 cocok,
  lalu menjalankan validasi, backup, dan pemasangan spec root-owned. Output
  mengonfirmasi `root:root 644 /etc/eth-cms/staging/cms.compose.yaml` serta
  `Compose egress terpasang dan tervalidasi`. Tidak ada recreate pada langkah ini.
- [x] Output Docker operator mengonfirmasi `eth-cms-api:e16d74ac27cf` dan
  `eth-cms-web:e16d74ac27cf` aktif serta healthy. PostgreSQL `17-bookworm` juga
  healthy. Pemeriksaan publik agent dengan User-Agent verifikasi mengonfirmasi
  health endpoint staging dan apex production merespons HTTP 200/status `ok`.
- [x] Operator mengonfirmasi API terhubung ke `eth-cms-staging_internal` dan
  `eth-cms-staging_egress` setelah recreate. Pemeriksaan menghasilkan
  `DNS Spaces OK` dan unsigned HTTPS HEAD 403; ini membuktikan DNS/TLS/HTTP.
  Operator kemudian mengonfirmasi create/upload banner berhasil pada release baru.
- [x] Workflow release `9b1e789` staging dan production terkonfirmasi sukses.
- [ ] Lengkapi pengujian refresh/logout dan penolakan akses untuk penerimaan rilis lengkap.
- [x] Kandidat automation production tersedia di repository: workflow dari
  `prod`, helper promosi artifact staging tanpa rebuild, sudoers terbatas, serta
  runbook bootstrap. Sintaks Bash/YAML/sudoers dan 19 skenario sandbox lulus;
  custom dump/restore PostgreSQL 17 juga lulus pada database sementara terpisah.
- [x] Kandidat automation `9b1e789` dirilis ke staging dan prod; helper/env
  production terpasang, bootstrap serta HTTPS health/login berhasil. Akun admin
  production sudah lolos login API dan akses CMS; uji browser/content masih tersisa.
- [x] Operator melaporkan artikel uji sudah terbit di staging. Pemeriksaan publik
  29 November mengonfirmasi list dan detail artikel merespons HTTP 200, ID
  `f00ba2a2-a83d-4389-894d-e3b091163249`, slug
  `daftar-lengkap-nama-bagian-bagian-kapal-dan-fungsinya`. Metadata cover WebP
  924×490 dan banner PNG 2288×1776 menunjuk CDN Spaces dengan prefix
  `articles/staging/covers/` dan `articles/staging/banners/`. Ini memverifikasi
  read API serta metadata; byte media dan alur sesi belum diuji pada pemeriksaan ini.

## Persiapan sinkronisasi branch sebelum production

Operator meminta target alur tiga branch `dev` → `staging` → `prod`. Pada
pemeriksaan awal remote 29 November, branch release existing masih `main` dan
`staging`; `dev`/`prod` belum tersedia. Kandidat penggabungan sekarang berada
di `dev`; branch `prod` kemudian dibuat pada exact SHA staging `9b1e789` setelah
helper/env production dipasang dan uji backup/restore VM lulus. Workflow/helper
CMS production memakai `prod`, sementara perpindahan web masih tersisa.
Workflow web production dan helper aktif
masih terikat `main`. Pergantian nama branch memerlukan perubahan workflow,
referensi fetch helper, salinan root-owned VM, dan pengaturan default/protection
GitHub yang relevan; jangan menganggap rename saja memindahkan deployment.

Snapshot pemeriksaan sebelum sinkronisasi:

- `origin/main`: `90c7528`; `origin/staging` dan branch fitur CMS: `2b85ebe`.
- Ada 13 commit main yang belum masuk staging, dengan perubahan web dan satu
  dokumen alur Ducking. Candidate staging harus mencakup perubahan main ini
  sekaligus perubahan CMS/API yang belum ada di main.
- Simulasi `git merge-tree` menemukan konflik di
  `apps/web/app/assets/css/main.css` dan
  `apps/web/app/components/marketing/IllustratedCtaBanner.vue`. Resolusi perlu
  mempertahankan shared layer CMS/web serta optimasi web dari main.
- Belum ada merge, perubahan nama branch, atau deployment akibat pemeriksaan ini.
  Perbaikan egress dan catatan operasional dipisahkan dari pekerjaan merge;
  urutan setelah push ada pada bagian NEXT di atas.

### Hasil penggabungan kandidat dev — 29 November 2026

Kandidat `dev` menggabungkan branch CMS/perbaikan egress `c942e67` dengan
`origin/main` pada `90c7528`. Konflik diselesaikan dengan mempertahankan import
CSS shared `@eth/ui` sekaligus utility `defer-render` dari main. CTA web tetap
memakai komponen shared, dengan prop `loadImage` diteruskan ke layer agar
optimasi pemuatan gambar main tetap bekerja; default CMS tetap memuat gambar.

Tiga koreksi tipe web turut diperiksa: meta keywords glosarium dipasang melalui
`useHead`, tipe query tracking mengikuti `LocationQueryValue`, dan parameter
tarif kalkulator dianotasi `number`. Nilai default/perhitungan tetap sama.

Verifikasi kandidat lokal:

- Web: `nuxt typecheck`, production build, 4 tes kalkulator, dan 13 tes produk lulus.
- CMS: type-check dan production build lulus.
- API: lint, build, dan type-check lulus. Source API serta dependency/lockfile
  tidak berubah dari kandidat CMS sebelumnya; suite 58 tes API telah lulus pada
  verifikasi sebelumnya, bukan dijalankan ulang pada penggabungan web ini.
- Pemeriksaan headless memakai build production kandidat dan snapshot main
  terpisah. Home, Sourcing, detail Airwaybill, login CMS, dan form create CMS
  diuji pada 320, 390, 768, 1023, 1024, 1280, serta 1440px. Termasuk baseline
  main pada 390/1440px dan layar laptop 1280×600, total 44 kasus lulus tanpa
  overflow, error runtime, atau kegagalan breakpoint navbar 1024px.
- Dua belas pasangan screenshot pada 390/1440px (bagian atas halaman dan CTA)
  konsisten dengan main. Perbedaan hanya overlay scrollbar/variasi raster kecil;
  area konten cocok setelah scrollbar dikecualikan dengan toleransi 2 level kanal.
  Referensi Figma tidak tersedia; pembanding visual adalah source main existing.
- API CMS untuk pemeriksaan form memakai fake terisolasi, dan request produk
  diblokir/diganti respons uji. Tidak ada panggilan Ducking berbayar atau perubahan
  database/Spaces VM dari pemeriksaan ini.

Release runtime staging sudah terverifikasi memakai image API/CMS
`e16d74ac27cf`, keduanya healthy; PostgreSQL juga healthy. Compose egress sudah
dipasang di VM. Koneksi Spaces serta upload banner sesudah recreate sudah
dikonfirmasi operator. Workflow release berikutnya `9b1e789` staging dan prod
sukses; detail ada pada checkpoint terbaru. File helper/Compose kandidat
tersebut sama dengan sumber perbaikan yang dipasang. Nama `dev`/`prod` dan jalur deploymentnya dimigrasikan secara
terencana; `main` tetap sumber web production sampai migrasi pipeline web aktif,
sedangkan CMS/API production kini memakai `prod`.

Workflow staging saat ini hanya mendeploy CMS/API, bukan `apps/web`. Sinkronisasi
Git membawa kode web terbaru ke kandidat, tetapi tidak menyiapkan website
marketing staging. Verifikasi kode gabungan tetap memerlukan build/regresi web;
jika web harus dibuka pada hostname staging, jalur deployment web staging perlu
disiapkan tersendiri. Kode rilis diuji bersama, sementara secret/database/prefix
media tetap terpisah per environment.

## Insiden upload banner: DNS Spaces — 29 November 2026

`GET /api/auth/me` berhasil HTTP 200, tetapi `POST /api/cms/banners` mendapat
500. Log API untuk request terkait menunjukkan:

```text
getaddrinfo EAI_AGAIN cargoindo.sgp1.digitaloceanspaces.com
```

Error ini terjadi saat resolusi DNS endpoint Spaces, sebelum verifikasi hasil
upload. Endpoint sudah dibaca oleh SDK; keberadaan/nilai credential dan izin
bucket belum terbukti benar hanya dari log ini. Konfigurasi storage juga dibaca
saat upload, sehingga keberhasilan healthcheck/login tidak menguji Spaces.

Compose lama menghubungkan API hanya ke network `internal: true`, yang tidak
menyediakan jalur keluar ke Spaces. Pengujian container lokal mereproduksi
`EAI_AGAIN` dengan hostname yang sama. Setelah menambahkan bridge outbound,
DNS berhasil dan unsigned HTTPS HEAD merespons 403. Respons unsigned ini
membuktikan koneksi DNS/TLS/HTTP, bukan validasi credential atau izin upload.

Perbaikan repository menghubungkan API ke `internal` dan `egress` (bridge biasa).
PostgreSQL/migration tetap hanya `internal`, CMS tetap `internal` + `gateway`,
dan tidak ada host port baru. Validasi Compose serta pengujian DNS/HTTPS sebelum
dan setelah penambahan network lulus secara lokal.

Untuk pemulihan terkontrol, operator dapat membuat network
`eth-cms-staging_egress` berlabel Compose project `eth-cms-staging` dan network
`egress`, lalu menghubungkan hanya `eth-cms-staging-api-1` ke sana. Setelah
langkah ini, operator melaporkan create banner berhasil. Koneksi manual bersifat
sementara sampai perubahan dicatat di Compose root-owned; recreate dari spec
lama dapat melepasnya.

Perbaikan sudah disimpan pada `c942e67` dan operator memasang Compose ke
`/etc/eth-cms/staging/cms.compose.yaml` dengan backup, owner `root:root`, mode
`0644`, serta validasi memakai environment staging. Isi helper/Compose kandidat
gabungan `e16d74a` telah dibandingkan dan sama dengan sumber tersebut sebelum
push staging. Jangan mengubah helper atau menjalankan ulang seluruh stack untuk
perbaikan network API ini.

Create banner dan publish artikel uji sudah dilaporkan berhasil setelah pemulihan
jaringan. Bukti URL gambar, prefix media staging, dan public read API masih perlu
dicatat. Jika muncul error credential/izin baru, diagnosis dari request ID baru;
jangan menyimpulkan seluruh kriteria penerimaan lulus dari satu artikel.

### Pemasangan Compose egress persisten oleh operator VM

Source Compose yang diperlukan tersedia pada exact commit
`c942e67ca878b6217c392d070a03cc738c9ab141` dan tidak berubah dalam penggabungan
dev. Jalankan tahap berikut satu per giliran; agent tidak mengambil akses SSH VM.

Tahap pertama mengambil file tanpa mengganti HEAD checkout atau Caddy:

```bash
GIT_SSH_COMMAND='ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i /home/ethapps/.ssh/eth-web-deploy -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes' \
git -C /opt/eth-web fetch --no-tags git@github.com:ETH-APPS/eth-web.git refs/heads/codex/article-cms-plan &&
git -C /opt/eth-web show c942e67ca878b6217c392d070a03cc738c9ab141:deploy/cms.compose.yaml > /tmp/cms.compose.egress.yaml &&
sha256sum /tmp/cms.compose.egress.yaml
```

Checksum yang diharapkan adalah
`5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e`.
Setelah hasil cocok, tahap berikut memvalidasi kandidat memakai env staging,
menyimpan backup spec lama, dan memasang salinan root-owned. Operator sudah
melaporkan tahap ini berhasil pada 29 November; owner/mode `root:root 644` dan
pesan sukses dikonfirmasi. Koneksi setelah recreate dan upload banner kandidat
`e16d74a` kemudian dikonfirmasi berhasil oleh operator.

```bash
sudo bash <<'SH'
set -euo pipefail
candidate='/tmp/cms.compose.egress.yaml'
installed='/etc/eth-cms/staging/cms.compose.yaml'
expected='5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e'
actual="$(sha256sum "$candidate")"
[[ "${actual%% *}" == "$expected" ]]

env -i PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' \
  IMAGE_TAG='2b85ebeb9c8d' \
  POSTGRES_ENV_FILE='/etc/eth-cms/staging/postgres.env' \
  API_ENV_FILE='/etc/eth-cms/staging/api.env' \
  CMS_ENV_FILE='/etc/eth-cms/staging/cms.env' \
  CMS_NETWORK_ALIAS='cms-staging' \
  docker compose --project-name eth-cms-staging --env-file /dev/null \
    --file "$candidate" config --quiet

cp -a --update=none "$installed" "${installed}.before-egress"
install -o root -g root -m 0644 "$candidate" "$installed"
cmp --silent "$candidate" "$installed"
printf 'Compose egress terpasang dan tervalidasi; container tidak di-recreate.\n'
SH
```

Tag image di atas hanya untuk parsing/validasi spec, bukan memilih release baru.
Tidak ada `up`, restart, perubahan database, Caddy, atau tunnel pada tahap ini.
Setelah salinan spec cocok, kandidat dev dapat dipromosikan ke staging dan
hasil recreate API/CMS serta koneksi Spaces diperiksa lagi.

## Handoff setelah login staging berhasil — 29 November 2026

Bagian ini merekam checkpoint historis sebelum bootstrap production. Source
release dan urutan pekerjaan terbaru mengikuti bagian NEXT serta
[runbook production](../deployment/cms-production.md); jangan mengulang bootstrap
berdasarkan daftar historis di bawah.

Deployment, migration, healthcheck, HTTPS, header `noindex`, provisioning, dan
login browser berhasil sesuai bukti di atas. Create banner berhasil dilaporkan
setelah pemulihan DNS melalui koneksi egress manual. Perbaikan Compose aktif
sudah dipasang dan API/CMS kandidat baru healthy; koneksi Spaces serta upload
banner setelah recreate juga sudah dikonfirmasi. Ini belum
merupakan penerimaan penuh Fase 5 atau hasil audit keamanan.
Cloudflare Access tetap ditunda sesuai keputusan operator;
staging dapat dijangkau publik dan operasi CMS memakai autentikasi aplikasi.
Website production masih memakai katalog lokal dan healthcheck terakhir sehat.

Urutan pekerjaan berikutnya:

1. Periksa hasil deployment staging `e16d74a`. Compose egress sudah dipasang
   root-owned dengan backup dan validasi; pastikan kandidat baru sehat dan
   koneksi Spaces tetap bekerja setelah recreate API/CMS.
2. Selesaikan uji sesi: refresh setelah login, logout, lalu akses langsung route
   dashboard tanpa sesi. Verifikasi juga akun tanpa `CMS_ACCESS` ditolak.
3. Jalankan alur artikel dari browser: siapkan kategori/tag dan banner jika masih
   kosong, upload cover/gambar isi/banner, lalu publish artikel uji berlabel
   staging. Pakai konten nonrahasia dan pastikan objek masuk `articles/staging`.
   Verifikasi daftar/detail melalui API; website marketing belum mengambil API.
4. Uji kegagalan yang relevan (misalnya slug duplikat dan upload ditolak) serta
   rollback staging sesuai checklist. Catat hasil dan artifact release; siapkan
   backup/restore, konfigurasi, dan provisioning production sebelum rilisnya.
5. Pada rencana awal, promosi production diarahkan ke main. Target kemudian
   diperbarui menjadi `prod` untuk CMS/API dan bootstrap sudah berhasil;
   `main` masih sumber web selama transisi pipeline.
   Integrasi artikel website dan migrasi tujuh artikel tetap Fase 6.

Dokumentasi checkpoint ini tidak menyimpan password akun uji. Perubahan Caddy di
VM masih berbeda dari file repository; pertahankan route aktif dan backup saat
menyiapkan perubahan konfigurasi selanjutnya. Pada checkpoint historis ini belum
ada deploy production; keberhasilan rilis berikutnya dicatat pada bagian NEXT.

## Route Caddy, tunnel, DNS, dan Access

### Konfigurasi Caddy yang sudah aktif di VM

Konfigurasi berikut dipasang manual pada 29 November. File sumber repository
`deploy/Caddyfile` masih berisi catch-all web; push Git tidak memasang route ini
di VM. Pertahankan penambahan VM saat memperbarui checkout atau konfigurasi.

```caddyfile
{
    auto_https off
    admin off
}

http://cms-staging.ethcargoindo.com {
    encode zstd gzip
    header X-Robots-Tag "noindex, nofollow"
    reverse_proxy cms-staging:3000
}

http://cms.ethcargoindo.com {
    encode zstd gzip
    header X-Robots-Tag "noindex, nofollow"
    reverse_proxy cms-production:3000
}

:80 {
    encode zstd gzip
    reverse_proxy web:3000
}
```

File host `/opt/eth-web/deploy/Caddyfile` di-bind mount ke
`/etc/caddy/Caddyfile` dalam `eth-web-gateway-1`. Tulis perubahan ke file yang
sama tanpa mengganti inode mount; cara yang sudah dipakai adalah `cat` kandidat
ke file aktif melalui shell root, setelah menyimpan backup dan memvalidasi
kandidat. Jangan mengembalikan catch-all saja saat memasang file repository.

Proses aktif sudah diperiksa sebagai
`caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`. Dengan `admin off`,
perintah `caddy reload` melalui admin API tidak digunakan. Setelah validasi
file aktif, operator menjalankan:

```bash
sudo docker exec eth-web-gateway-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
sudo docker kill --signal=USR1 eth-web-gateway-1
```

`SIGUSR1` meminta reload konfigurasi, bukan menghentikan container. Prosedur ini
bergantung pada startup memakai `caddy run` dengan file konfigurasi, tanpa
`--resume` atau perubahan konfigurasi melalui admin API. Periksa ulang startup
jika mekanisme menjalankan Caddy berubah. Lihat [dokumentasi sinyal Caddy](https://caddyserver.com/docs/command-line#signals).

Backup sebelum penambahan staging adalah
`/opt/eth-web/deploy/Caddyfile.before-cms-staging`. Snapshot sebelum penambahan
production adalah `/etc/eth-cms/production/Caddyfile.before-production`; gunakan
snapshot ini untuk membatalkan route production sambil mempertahankan staging.
Pulihkan isi snapshot yang sesuai ke file aktif dengan tetap mempertahankan inode, validasi,
kemudian reload melalui mekanisme yang sama. Jangan memakai `compose down`
atau recreate gateway/tunnel untuk mengganti route ini.

Pada 29 November pukul 13:18:46 UTC, operator mengonfirmasi pemasangan route
production, validasi file aktif, dan reload `SIGUSR1` berhasil. Ketiga request ke
`http://127.0.0.1:8080/api/health` menggunakan header Host merespons HTTP 200
dengan `{"status":"ok"}`:

| Host | X-Robots-Tag |
| --- | --- |
| `cms.ethcargoindo.com` | `noindex, nofollow` |
| `cms-staging.ethcargoindo.com` | `noindex, nofollow` |
| `ethcargoindo.com` | Tidak ada |

Ini memverifikasi routing lokal Caddy. Setelah konfigurasi tunnel/DNS oleh
operator, HTTPS publik production kemudian juga terverifikasi pada health/login.

### Konfigurasi Cloudflare dan pemeriksaan publik

Tiga pengaturan mempunyai fungsi berbeda:

| Pengaturan | Nilai atau peran |
| --- | --- |
| Published application route pada tunnel `ethcargo` | Hostname `cms-staging.ethcargoindo.com`, path kosong, service `HTTP`, URL `gateway:80`. |
| Published application route production | Screenshot mengonfirmasi `cms.ethcargoindo.com` berhasil ditambahkan; target layanan `HTTP gateway:80` pada tunnel `ethcargo`, HTTPS health/login lulus. |
| DNS pada zone `ethcargoindo.com` | Dashboard route sudah membuat CNAME `cms-staging` dan `cms` menuju `8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com`. Jangan membuat record duplikat. |
| Cloudflare Access | Membatasi akses sebelum halaman CMS; sementara ditunda atas keputusan operator. |

Pada dashboard yang ditunjukkan operator, buka tunnel `ethcargo`, lalu
**Add route → Published application** (atau tab **Routes**). Route menuju Caddy
`http://gateway:80`; Caddy memilih upstream `cms-staging:3000` berdasarkan Host.
Hostname production `cms.ethcargoindo.com` sudah ditambahkan dengan layanan yang
sama; Caddy memilih `cms-production:3000`. Screenshot operator mengonfirmasi
`Route added successfully` dan CNAME `cms` dibuat dashboard; tidak perlu menambah
DNS manual untuk hostname tersebut.
DNS saja tidak menambahkan aturan ingress tunnel. Jangan mengganti route apex,
`www`, `revamp-preview`, atau record layanan `api`, `member`, dan `cdn`.

Cloudflare Access ditunda karena izin role, bukan karena DNS dapat menggantikan
pembatasannya. `noindex` menginstruksikan crawler yang mematuhinya untuk tidak
mengindeks; header tersebut tidak membuat URL privat. Login CMS tetap diperlukan
untuk operasi terproteksi; login browser sudah dilaporkan berhasil, sedangkan
uji sesi lanjutan dan kasus penolakan akses masih tersisa. Jangan memblokir crawl
melalui `robots.txt` sebagai pengganti `noindex`, karena crawler perlu membaca
header tersebut. Tidak ada hasil pemeriksaan indeks Google yang sudah dicatat.

Pemeriksaan publik berikut sudah lulus pada 29 November dan dapat diulang
setelah perubahan route atau release:

```bash
curl --fail --silent --show-error --include --max-time 20 https://cms-staging.ethcargoindo.com/api/health
curl --fail --silent --show-error --dump-header - --output /dev/null --max-time 20 https://cms-staging.ethcargoindo.com/login
```

Health endpoint sudah merespons HTTP 200 dengan body `{"status":"ok"}`. Header
`X-Robots-Tag: noindex, nofollow` terverifikasi pada kedua respons. Langkah
berikutnya adalah melengkapi uji sesi (refresh/logout/penolakan akses) dan alur
artikel melalui HTTPS; login browser sudah dilaporkan berhasil.
Kegagalan melihat menu Access tidak otomatis
berarti akun juga kehilangan izin mengatur route tunnel; cocokkan izin tindakan
yang benar-benar ditolak.

## Persiapan dan bootstrap VM

Status berikut merujuk bukti 29 November, bukan perintah untuk mengulang bootstrap.

- [x] Kapasitas dan service existing diperiksa; sebelum bootstrap production,
  tersedia 44 GB disk, 14 GiB RAM available dari 15 GiB, dan 4 CPU. Runner,
  gateway, serta tunnel berjalan. Angka kapasitas ini adalah snapshot saat itu.
- [x] Dockerfile CMS/API memakai build monorepo dan frozen lockfile, runtime
  non-root, serta label source SHA. CMS memasukkan `@eth/ui`; API menyertakan
  Prisma Client, driver, dan validator media. `.env` dikecualikan dari build context.
- [x] Liveness CMS `/api/health` dan readiness API `/health` tersedia. Health
  diperiksa tanpa login atau pencarian produk Ducking berbayar.
- [x] Compose per environment menyediakan healthcheck, restart policy, batas log,
  network internal, egress API, serta volume persisten. PostgreSQL memakai
  `17-bookworm`; API/database tidak dipublikasikan pada host.
- [x] File env root-owned terpisah tersedia pada `/etc/eth-cms/staging/` dan
  `/etc/eth-cms/production/`, mode 0600. Nama env terdokumentasi; nilainya tidak
  dicatat. Validator production membuktikan database/user/password konsisten,
  secret JWT/sesi berbeda dari staging, origin/prefix sesuai, dan Spaces terisi.
- [x] Migration committed dijalankan melalui image migration sekali jalan dengan
  `prisma migrate deploy`. Tidak memakai `migrate dev`, `db push`, atau reset DB.
- [x] Akun staging dan production diprovisi tersendiri melalui register/login API,
  grant `CMS_ACCESS`, serta AuthorProfile. Utility CMS tidak memberi role `STAFF`;
  permission kargo bukan prasyarat akses CMS. Akun/sesi staging tidak disalin.
- [x] Hostname Caddy eksplisit untuk kedua CMS terpasang sebelum catch-all web,
  tervalidasi, dan direload. Snapshot sebelum production mempertahankan staging.
- [x] Route Named Tunnel dan CNAME kedua CMS tersedia. HTTPS health/login kedua
  CMS HTTP 200 dengan `noindex`; endpoint terproteksi tanpa sesi HTTP 401.
- [x] Prefix env Spaces terpisah: staging `articles/staging`, production
  `articles/production`. Upload production ke prefix tersebut masih perlu diuji.
- [ ] Aktifkan Cloudflare Access staging setelah izin akun tersedia, sesuai
  keputusan operator yang menundanya. `noindex` bukan pembatasan akses.
- [ ] Tindak lanjut pemisahan bucket/credential Spaces. Saat ini bucket `cargoindo`
  dibagi dengan prefix terpisah; media staging yang public dapat dibuka melalui URL.

## CI dan CD per aplikasi

CMS/API berjalan dari `staging` dan `prod`; web masih memakai `main` selama transisi.

- [ ] Tambahkan CI pull request untuk frozen install, lint/type-check, build, dan
  tes aplikasi yang terpengaruh pada runner terisolasi. Workflow deployment bukan
  pengganti seluruh pemeriksaan PR; jangan menjalankan PR tak tepercaya di VM production.
- [x] Filter path CMS/API mencakup app, shared UI, lockfile/workspace/tooling dan
  file deployment terkait. Source aplikasi pada artifact ditautkan ke exact SHA.
- [ ] Sesuaikan filter dan sumber workflow/helper web ketika cutover ke `prod`.
  Workflow web existing masih memicu deploy untuk push main; registrasi workflow
  production di main memakai `[skip ci]`, bukan perubahan umum filter web.
- [x] Job deploy staging serta production memiliki concurrency dan lock per
  environment. Helper production juga mengambil lock staging/web sebelum promosi.
- [x] Helper root-owned memiliki target environment tetap, tanpa argumen bebas,
  dan menerima satu exact SHA lewat stdin. Sudoers hanya mengizinkan helper itu.
- [x] Staging membangun kandidat `9b1e789`; production memakai ulang ketiga image
  dari SHA yang sama. Image ID API/CMS cocok container staging; revision label
  ketiga artifact cocok. Manifest production menyimpan SHA, image ID, dan backup.
- [x] Promosi `staging` → `prod` mempertahankan SHA artifact tanpa merge/rebuild
  baru. Perubahan source/dependency saat merge release berikutnya harus diuji
  sebagai kandidat baru di staging dahulu. Jangan mendorong commit docs-only ke
  prod lalu menganggap image tag SHA baru sudah tersedia.
- [x] Helper/Compose/sudoers dipasang dan divalidasi operator secara terpisah dari
  push Git. Helper membandingkan source release dengan salinan VM sebelum deploy.
- [x] Bootstrap database dibedakan dari upgrade; deploy pertama production sukses.
  Log helper membuktikan web, gateway, tunnel, aplikasi staging, dan PostgreSQL
  production tidak diganti di luar target application swap.

## Backup, kegagalan, dan rollback

- [x] Dump custom production sebelum migration dibuat di luar volume database,
  tidak kosong, dan archive diperiksa dengan `pg_restore --list`. Path tercatat
  pada runbook dan manifest. Dump bootstrap ini mendahului akun production.
- [x] Uji PostgreSQL 17 sementara pada VM berhasil membuat dump, restore ke DB uji
  lain, dan membaca sentinel kembali. Fixture lokal dan 19 skenario helper juga lulus.
- [ ] Buat backup setelah provisioning akun production dan uji restore backup
  terbaru ke database sementara. Belum ada bukti backup yang memuat akun/profil ini.
- [ ] Tetapkan backup periodik, salinan di luar VM, jadwal, serta retensi.
  Backup di VM yang sama belum melindungi dari hilangnya VM/storage.
- [x] Helper menghentikan deploy sebelum swap bila backup/migration gagal. Rollback
  aplikasi dan cleanup bootstrap lulus sandbox; database/backup dipertahankan.
  Tidak ada schema rollback destruktif atau penghapusan konten/volume otomatis.
- [ ] Uji rollback pada VM dengan aplikasi/DB nyata dan verifikasi login/read API
  sesudah pulih. Retain artifact sebelumnya; release pertama belum mempunyai
  image production pendahulu untuk dipulihkan.
- [ ] Pastikan migration release berikutnya kompatibel dengan rollback aplikasi.
  Restore data adalah operasi tersendiri; mengembalikan image tidak membatalkan migration.

## Checklist penerimaan rilis

- [x] Staging/production healthy; HTTPS health/login dan header `noindex` kedua
  hostname terverifikasi, endpoint auth/banner tanpa sesi ditolak 401.
- [x] Akun production Baariq Ayumi memiliki `CMS_ACCESS`, profil penulis,
  `loginApi: OK`, dan `cmsAccess: OK`. Utility mengakhiri sesi API verifikasi.
- [x] Operator melaporkan login browser staging, create banner, dan publish artikel
  uji; public list/detail serta metadata cover/banner `articles/staging` terverifikasi.
- [ ] Uji login browser production, refresh halaman, logout, serta akses sesudah
  logout. Verifikasi user tanpa permission dan isolasi sesi staging–production.
- [ ] Uji upload cover/body/banner dan create/read API production menggunakan
  konten yang disetujui; periksa relasi kategori/tag/banner/penulis dan URL media.
  Tidak ada delete CMS pada MVP.
- [ ] Lengkapi pemeriksaan multipart/limit, CSRF Origin, cookie host-only/HttpOnly/
  Secure, error yang aman, serta tidak adanya token pada respons sesi/log pada VM.
- [x] Kandidat gabungan egress/CMS dan optimasi web main sudah melalui build/
  type-check terkait, 17 tes web, 44 kasus responsive, serta baseline 390/1440 px.
  Source aplikasi/dependency `9b1e789` sama dengan kandidat gabungan `e16d74a`.
- [x] Health web publik apex/`www` berhasil tanpa request produk Ducking berbayar.
  Website tetap memakai katalog artikel lokal.
- [ ] Selesaikan backup setelah provisioning, backup periodik/di luar VM, dan
  latihan restore/rollback sesuai bagian operasional di atas.
- [ ] Catat penerimaan penuh Fase 5 setelah uji browser/content selesai. Integrasi
  web dan migrasi tujuh artikel adalah Fase 6; rencanakan akses server web ke API
  privat tanpa mengambil alih `api.ethcargoindo.com` milik layanan sebelumnya.

Sumber keputusan: [deployment existing](../../deploy/README.md),
[frontend CMS](01-frontend-plan.md), dan
[arsitektur package Turborepo](https://turborepo.dev/docs/core-concepts/package-types).
