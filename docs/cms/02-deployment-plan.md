# Deployment CMS, API, dan database

Rencana dan catatan operasional. Disepakati 27 November 2026; status diperbarui
29 November 2026 berdasarkan log Actions, output VM, dan screenshot operator.
Ikuti [fase CMS](00-phases.md) serta [operasional existing](../../deploy/README.md).
Rilis CMS dijalankan setelah login/create lokal lulus. Perubahan VM, DNS, secret,
atau helper root-owned tetap merupakan pekerjaan fase deployment tersendiri.

## Kondisi existing dan batas rilis

- `apps/web` berjalan melalui Cloudflare Named Tunnel → Caddy → web Nitro.
- Workflow `deploy-web.yml` dipicu setiap push `main`; helper existing fetch
  `origin/main` terbaru, membangun web, lalu mengganti hanya container web.
- CMS/API/PostgreSQL staging sudah berhasil dideploy dari commit `2b85ebe` ke
  project `eth-cms-staging`; release gabungan `e16d74a` kemudian terverifikasi
  healthy dengan image API/CMS bertag `e16d74ac27cf`. Caddy di VM sudah
  mempunyai route CMS staging sebelum catch-all web. Route tunnel dan CNAME sudah
  dibuat; HTTPS publik `/api/health` serta `/login` terverifikasi HTTP 200 dengan
  `noindex`. Akun uji sudah diprovisi; login API dan login CMS melalui browser
  dilaporkan berhasil. Refresh/logout, penolakan akses, dan alur artikel masih
  perlu diuji. CMS/API/database production
  belum dirilis. `api.ethcargoindo.com` masih milik layanan sebelumnya.
- Helper/Compose/sudoers/env root-owned di VM tidak otomatis diperbarui oleh push.
  Kondisi VM pada docs existing berasal dari output operator; cek ulang saat
  fase deployment, bukan menganggap snapshot tersebut masih pasti berlaku.

Rilis pertama memasang CMS dan backend; web publik tetap memakai katalog lokal.
Integrasi artikel web dimulai sesudah perubahan ada di `main` dan API production
sehat. Tidak menjalankan migrasi tujuh artikel sebagai prasyarat rilis CMS pertama.

## NEXT — setelah push perbaikan egress dan handoff

Perbaikan Compose dan catatan operasional disimpan di branch fitur
`codex/article-cms-plan` pada `c942e67`. Kandidat `dev` menggabungkan perbaikan
tersebut dan CMS/API dengan web `main` pada `90c7528`; verifikasinya dicatat pada
bagian sinkronisasi di bawah. Push `dev` belum mempromosikan kandidat ke
`staging` atau mengubah production. Release runtime staging saat ini sudah
terverifikasi memakai image API/CMS `e16d74ac27cf` dan keduanya healthy;
PostgreSQL juga healthy. Branch web production tetap `main` pada `90c7528`.
Operator sudah memasang Compose egress permanen dan kandidat `e16d74a` sudah
dipush ke `staging`. Operator mengonfirmasi network `internal`/`egress`, DNS
Spaces, HTTPS unsigned HEAD 403, serta upload banner setelah recreate berhasil.
Public list/detail artikel merespons 200; metadata cover/banner memakai prefix
`articles/staging`. Workflow staging `9b1e789` terkonfirmasi sukses melalui API;
pemeriksaan sesi masih perlu dilengkapi.
Target alur berikutnya adalah `dev` → `staging` → `prod`, dengan migrasi dari
nama production existing `main` yang masih perlu dikerjakan.

Urutan kelanjutan untuk agent/operator berikutnya:

1. **Uji kandidat automation production melalui staging.** Helper, sudoers, dan
   workflow CMS/API production sudah disiapkan di repository beserta pengujian
   lokal. Kandidat `9b1e7890550c509ab1bc959987220523197f8c5a` sudah dipush ke
   `dev` dan `staging`. Operator mengonfirmasi API/CMS/PostgreSQL healthy,
   image ID API/CMS sesuai container aktif, dan label revision ketiga artifact
   cocok exact SHA. API GitHub juga mengonfirmasi
   [workflow staging sukses](https://github.com/ETH-APPS/eth-web/actions/runs/46264052179).
   Batas smoke test kandidat terbaru dicatat di runbook. Helper/Compose staging tidak diubah, sehingga
   tidak memerlukan pemasangan ulang source helper staging untuk kandidat ini.
2. **Bootstrap CMS/API production.** Pemeriksaan awal operator menemukan disk
   tersedia 44 GB dan belum ada container/file production. Env production kemudian
   dibuat; direktori `root:root 700`, ketiga env `root:root 600` terkonfirmasi.
   RAM tersedia 14 GiB dari 15 GiB dan 4 CPU; artifact staging terkonfirmasi.
   Helper/Compose/sudoers sudah terpasang; owner/mode dan ketiga checksum exact
   source `9b1e789` terkonfirmasi. Validasi env production di VM lulus tanpa
   menampilkan secret. Health/login/list artikel publik staging `200`; auth/me
   dan banners tanpa sesi `401`, semuanya dengan header `noindex, nofollow`.
   Uji custom dump/restore PostgreSQL sementara di VM lulus. Branch `prod` sudah
   dibuat pada exact SHA staging `9b1e789`, tetapi push awal tidak membuat run.
   Workflow kemudian didaftarkan di default branch `main` melalui commit CI-only
   `9c53e1a` dengan `[skip ci]`, lalu dispatch `prod` diterima. Run production
   `46265438329` selesai sukses pada 13:04:02 UTC. Log helper mengonfirmasi backup,
   migration, API/CMS healthy, manifest, dan ID layanan terlindungi tidak berubah.
   Operator kemudian mengonfirmasi API/CMS/PostgreSQL production healthy dan
   origin dari gateway `status: ok`. Route Caddy production sudah dipasang,
   divalidasi, dan direload melalui `SIGUSR1` pada 13:18:46 UTC. Health lokal
   production, staging, serta web semuanya HTTP 200/status ok; kedua CMS memiliki
   header `noindex, nofollow`. Snapshot sebelum production tersimpan. Screenshot
   operator berikutnya mengonfirmasi Published application route dan CNAME
   production berhasil dibuat. HTTPS health/login production HTTP 200 dengan
   `noindex`; auth/me dan banners tanpa sesi HTTP 401. Health staging/apex/www
   juga HTTP 200. Selanjutnya periksa akun existing dan provisioning/login
   production. Percobaan utility di VM sudah lolos checksum, tetapi berhenti
   pada validasi panjang password sebelum database diakses; provisioning belum
   terkonfirmasi. Ulangi input tersembunyi 8–128 karakter. Ikuti
   [runbook production](../../deploy/cms-production.md).
   Tidak ada data/akun uji staging yang disalin. Backup di luar VM/jadwal/retensi
   dan uji sesi lengkap tetap pekerjaan lanjutan sebelum penerimaan penuh.
   Web masih memakai `main` sampai cutover workflow/helper web terpisah selesai.
3. **Integrasi web artikel menyusul.** CMS/API production dirilis terlebih dahulu;
   migrasi tujuh artikel dan konsumsi API oleh website marketing tetap Fase 6.

Status yang belum dilengkapi: provisioning/login production, smoke test sesi kandidat terbaru, uji refresh/logout
dan penolakan akses, serta pemulihan release gagal. Read API, slug/ID, dan metadata
prefix media artikel uji sudah dicatat pada checkpoint di bawah.
Cloudflare Access tetap ditunda sesuai keputusan operator. Jalankan langkah VM
satu per giliran dan catat buktinya sebelum mencentang checklist berikutnya.

## Target layanan dan isolasi environment

| Bagian | Staging | Production |
| --- | --- | --- |
| Branch release CMS/API | `staging` | `prod` (target bootstrap); web existing masih `main` |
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

[Docker Compose CMS](../../deploy/cms.compose.yaml) memakai dua pemeriksaan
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
- [ ] Catat hasil akhir workflow serta lengkapi pengujian refresh/logout dan
  penolakan akses untuk penerimaan rilis lengkap.
- [x] Kandidat automation production tersedia di repository: workflow dari
  `prod`, helper promosi artifact staging tanpa rebuild, sudoers terbatas, serta
  runbook bootstrap. Sintaks Bash/YAML/sudoers dan 19 skenario sandbox lulus;
  custom dump/restore PostgreSQL 17 juga lulus pada database sementara terpisah.
- [ ] Rilis kandidat automation ke staging, pasang konfigurasi/helper production
  di VM, lalu bootstrap/publikasi CMS/API production. Belum dijalankan pada VM.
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
dikonfirmasi operator; hasil akhir workflow masih perlu dicatat. File helper/Compose kandidat
tersebut sama dengan sumber perbaikan yang dipasang. Nama `dev`/`prod` dan jalur deploymentnya dimigrasikan secara
terencana; `main` tetap menjadi sumber production sampai migrasi tersebut aktif.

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
5. Setelah kriteria staging dan prasyarat production lulus, promosikan perubahan
   teruji ke `main` lalu rilis CMS/API production sebagai pekerjaan terpisah.
   Integrasi artikel website dan migrasi tujuh artikel tetap Fase 6.

Dokumentasi checkpoint ini tidak menyimpan password akun uji. Perubahan Caddy di
VM masih berbeda dari file repository; pertahankan route aktif dan backup saat
menyiapkan perubahan konfigurasi selanjutnya. Tidak ada merge atau deploy
production yang dilakukan sebagai bagian pembaruan dokumentasi ini.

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

- [ ] Periksa kapasitas VM/disk, service existing, akses runner, DNS, dan tunnel.
  Pastikan penambahan CMS/API/database muat tanpa menghentikan website aktif.
- [ ] Buat Dockerfile CMS dan API dengan build monorepo dari root, dependency
  sesuai lockfile, runtime non-root, dan image berlabel source SHA. Build CMS
  memasukkan dependency `@eth/ui`; API menyertakan Prisma Client dan kebutuhan
  runtime driver/image validator. Jangan memasukkan `.env` dalam image.
- [ ] Tambahkan liveness CMS `GET /api/health` yang tidak membutuhkan login,
  database, atau request berbayar; API menyediakan readiness `GET /health`
  dengan pemeriksaan database dan respons aman tanpa rincian koneksi.
- [ ] Tambahkan Compose/environment-specific runtime, healthcheck, restart policy,
  batas log, network, serta volume database persisten. Pin release PostgreSQL
  yang kompatibel dengan development saat bootstrap; jangan memakai `latest`.
- [ ] Provision secret melalui file root-owned di `/etc/eth-cms/staging/` dan
  `/etc/eth-cms/production/`, mode 0600. File aplikasi terpisah dari file database.
  Dokumentasikan nama env, bukan nilai rahasianya.
- [ ] CMS memerlukan `NUXT_API_BASE_URL`, `NUXT_CMS_ORIGIN`, dan secret sesi sesuai
  versi Nuxt Auth Utils yang dipin. API memerlukan `DATABASE_URL`,
  `JWT_ACCESS_SECRET`, konfigurasi logging, serta seluruh `SPACES_*` existing.
  Gunakan user/database dan secret JWT yang berbeda untuk setiap environment.
- [ ] Jalankan migration yang sudah di-commit dengan `prisma migrate deploy`
  sebagai job sekali jalan dari release API. Tidak memakai `migrate dev`,
  `db push`, atau reset database pada deployment.
- [ ] Bootstrap staging dahulu. Buat akun melalui register existing agar password
  di-hash, lalu provision `CMS_ACCESS` dan AuthorProfile secara administratif.
  Izin CMS tidak memerlukan perubahan role menjadi `STAFF` yang juga memberi
  akses operasional kargo. Siapkan kategori/tag/banner melalui CMS/API sesuai
  kebutuhan. Production mempunyai provisioning tersendiri, tidak menerima
  salinan sesi atau akun dummy lokal.
- [x] Hostname Caddy eksplisit untuk kedua CMS sudah terpasang sebelum catch-all
  web, tervalidasi, dan reload terkontrol. Health lokal tiga host HTTP 200;
  header `noindex` ada pada kedua CMS.
- [x] Route hostname production pada Named Tunnel dan CNAME sudah dikonfirmasi
  operator. HTTPS health/login production HTTP 200 dengan `noindex`; auth/banner
  tanpa sesi HTTP 401. Health staging/apex/www tetap HTTP 200/status ok.
- [ ] Tindak lanjut: aktifkan pembatasan staging melalui Cloudflare Access setelah
  izin akun tersedia. Operator menundanya pada 29 November; keputusan ini tidak
  boleh dicatat sebagai staging sudah terbatas ke tim internal. CMS staging dan
  production ditargetkan mengirim `noindex, nofollow`; header HTTPS staging
  sudah terverifikasi pada health endpoint dan login. Production healthy dengan
  header HTTPS publik juga terverifikasi pada health endpoint dan halaman login.
- [ ] Bucket `cargoindo` sementara boleh dibagi dengan prefix berbeda. File
  staging yang public tetap dapat diakses lewat URL langsung; gunakan data uji
  nonrahasia. Pemisahan bucket/credential menjadi tindak lanjut.

## CI dan CD per aplikasi

Tetap satu repo. Target rilis terpisah; perubahan CMS tidak otomatis harus
mengganti container web publik.

- [ ] Tambahkan CI pull request untuk install frozen lockfile, lint/type-check,
  build aplikasi yang terpengaruh, dan tes relevan. Jalankan kode PR pada runner
  terisolasi; jangan mengeksekusi PR tak tepercaya pada runner VM production.
- [ ] Tentukan input perubahan secara eksplisit: `apps/cms/**` memengaruhi CMS;
  `apps/api/**` memengaruhi API; `packages/ui/**` memengaruhi CMS dan web;
  lockfile/workspace/tooling bersama memerlukan pemeriksaan semua consumer.
  Perubahan deployment menjalankan validasi script/Compose terkait.
- [ ] Sesuaikan trigger workflow web existing agar perubahan CMS/API saja tidak
  memicu deploy web. Perubahan shared UI tetap membangun dan memverifikasi web.
  Jangan sekadar membuat workflow CMS sambil membiarkan tiap push men-deploy web.
- [ ] Siapkan job deploy CMS/API staging dari branch `staging`, serta production
  dari `main` setelah pemeriksaan staging. Pakai concurrency/lock khusus setiap
  environment dan cegah deploy bersamaan yang menyentuh gateway yang sama.
- [ ] Tambahkan helper root-owned terpisah untuk deploy CMS/API dengan target
  environment yang tetap dan input release tervalidasi. Jangan membuat helper
  sudo yang menerima path, Compose, environment, atau shell command bebas.
- [ ] Build/test kandidat dari SHA tertentu; catat manifest source SHA, image
  digest, migration, dan hasil uji staging. Helper baru tidak boleh diam-diam
  mengganti kandidat dengan HEAD branch terbaru saat fetch.
- [ ] Setelah kandidat staging lulus, merge/promosikan perubahan yang sama ke
  `main`. Production memakai artifact yang sudah diuji; pastikan sumbernya ada
  dalam riwayat `main`. Jika resolusi merge mengubah kode aplikasi/dependency,
  uji kandidat baru di staging dahulu. Catat SHA merge dan SHA sumber artifact.
- [ ] Healthcheck dan bootstrap database membedakan instalasi pertama dari update
  rutin. Helper web existing memerlukan web sehat dan bukan alat bootstrap CMS.
- [ ] Pasang perubahan helper/Compose/sudoers di VM setelah operator meninjau
  diff, memvalidasi sintaks, dan menyimpan backup. Push Git saja belum cukup.
- [ ] Setelah deploy rutin, periksa bahwa hanya target CMS/API yang diganti;
  web, gateway, tunnel, dan volume database tetap seperti yang dimaksud.

## Backup, kegagalan, dan rollback

- [ ] Siapkan backup PostgreSQL production di luar volume aktif, sebelum migration
  dan secara berkala; dokumentasikan jadwal/retensi dan uji restore ke database
  terpisah sebelum menyatakan production siap.
- [ ] Simpan image/config release sebelumnya serta status migration. Terapkan
  migration yang kompatibel dengan rollback aplikasi; migration gagal menghentikan
  deploy sebelum aplikasi baru aktif. Jangan memakai schema rollback destruktif
  sebagai mekanisme otomatis.
- [ ] Jika readiness/smoke test gagal setelah swap, pulihkan image CMS/API yang
  kompatibel dan periksa ulang layanan. Jangan menghapus artikel baru, volume DB,
  atau file Spaces. Pemulihan data menjadi tindakan terpisah yang ditinjau.
- [ ] Uji simulasi release gagal dan rollback di staging, termasuk login dan
  pembacaan artikel setelah pulih. Retain artifact yang diperlukan untuk rollback.

## Checklist penerimaan rilis

- [ ] Staging: akun valid dapat login; akun tanpa `CMS_ACCESS` ditolak; refresh dan
  logout benar; sesi tidak berlaku di hostname production.
- [ ] Upload cover/body/banner masuk prefix staging dan URL gambar dapat dibuka;
  create satu artikel lengkap lalu periksa daftar/detail API beserta relasinya.
- [ ] Periksa proxy multipart, batas ukuran, error yang aman, CSRF Origin,
  host-only/HttpOnly/Secure cookie, dan tidak ada token pada respons sesi/log.
- [ ] Jalankan pemeriksaan CMS/API dan regresi web shared UI; catat SHA, digest,
  hasil tes, operator, serta environment. Jangan menganggap healthcheck sebagai
  bukti semua fitur berjalan.
- [ ] Setelah staging lulus dan perubahan ada di `main`, pasang release production
  dan provision akun asli. Verifikasi login serta create menggunakan artikel
  pertama yang memang disetujui untuk tersimpan; tidak ada delete CMS pada MVP.
- [ ] Periksa database/prefix production, HTTPS kedua hostname, log tanpa secret,
  restart layanan, backup/restore, dan prosedur rollback. Record uji staging tidak
  dipindahkan otomatis ke production.
- [ ] Periksa web publik melalui healthcheck/aset statis agar tidak memanggil API
  produk Ducking berbayar tanpa izin. Website tetap memakai katalog lokal.
- [ ] Catat rilis CMS/API selesai; buka pekerjaan Fase 6 untuk konsumsi artikel
  di website publik. SSR web nanti memerlukan akses server ke API production;
  rencanakan network alias privat khusus saat fase itu dimulai, bukan mengganti
  `api.ethcargoindo.com` yang masih digunakan layanan sebelumnya.

Sumber keputusan: [deployment existing](../../deploy/README.md),
[frontend CMS](01-frontend-plan.md), dan
[arsitektur package Turborepo](https://turborepo.dev/docs/core-concepts/package-types).
