# Bootstrap dan promosi CMS/API production

Status 29 November 2026: helper/Compose/sudoers serta env production terpasang dan
tervalidasi di VM; uji dump/restore database sementara di VM lulus. Branch `prod`
sudah dibuat pada exact SHA staging `9b1e789`. Push awal tidak membuat run;
setelah registrasi workflow pada default branch, manual dispatch diterima dan
[run pertama](https://github.com/ETH-APPS/eth-web/actions/runs/46265438329)
selesai sukses pada 13:04:02 UTC. Log helper mengonfirmasi backup, migration,
API/CMS healthy, dan manifest. Operator kemudian mengonfirmasi ketiga container
production healthy serta health dari gateway `{"status":"ok"}`. Route Caddy
production kemudian dipasang dan direload pada 13:18:46 UTC; health lokal
production, staging, dan web masing-masing HTTP 200. Kedua host CMS mengirim
`X-Robots-Tag: noindex, nofollow`. Screenshot operator kemudian mengonfirmasi
route Published application dan CNAME production berhasil dibuat. HTTPS health
serta halaman login production terverifikasi HTTP 200 dengan `noindex`; endpoint
auth/banner tanpa sesi HTTP 401. Provisioning/login akun production masih menunggu. Ikuti status terbaru di
[deployment CMS](../docs/cms/02-deployment-plan.md). Operator menjalankan command
VM satu langkah per giliran; agent tidak mengambil akses SSH.

## Batas layanan dan branch

| Bagian | Production CMS/API |
| --- | --- |
| Branch release | `prod`, dipromosikan dengan fast-forward dari SHA teruji staging |
| Project Compose | `eth-cms-production` |
| CMS hostname | `cms.ethcargoindo.com` |
| Alias pada network gateway | `cms-production` |
| Upstream CMS ke API | `http://api:3001` pada network internal production |
| Database | `eth_apps_production`, volume project production tersendiri |
| Spaces prefix | `articles/production` |
| Backup sebelum migration | `/var/backups/eth-cms/production/` |
| Manifest release | `/var/lib/eth-cms-deploy/production/manifests/` |

Website marketing tetap dirilis dari `main` dengan helper web existing sampai
cutover pipeline web ke `prod` disiapkan. Rilis CMS/API melalui `prod` tidak
mengganti web, gateway, tunnel, atau database staging. Jangan mengambil alih
`api.ethcargoindo.com`, yang masih dipakai layanan sebelumnya.

## Apa yang dilakukan helper production

[`deploy-cms-production.sh`](deploy-cms-production.sh) menerima satu exact commit
SHA melalui stdin dan menolak argumen. Workflow
[`deploy-cms-production.yml`](../.github/workflows/deploy-cms-production.yml)
hanya menerima branch `prod`; runner hanya diberi akses sudo ke helper root-owned.

1. Memeriksa mode/owner helper, Compose, dan env production serta konfigurasi
   staging yang dipakai untuk memeriksa pemisahan secret.
2. Mengambil lock production CMS, staging CMS, dan web. Deployment lain yang
   memakai lock tersebut harus selesai terlebih dahulu; tidak ada proses dibunuh.
3. Fetch `prod` dan `staging` melalui deploy key read-only SSH 443. SHA pemicu
   harus sama dengan head `origin/prod` dan termasuk riwayat staging.
4. Membuat worktree source bersih dan membandingkan helper/Compose terpasang
   dengan source kandidat. Push tidak memperbarui file root-owned di VM.
5. Menggunakan ulang image API, migration, dan CMS dari SHA tersebut. Tidak ada
   build, pull ulang artifact aplikasi, atau fallback ke HEAD terbaru. Label
   revision harus cocok, dan image ID API/CMS harus sama dengan container yang
   sedang healthy di staging.
6. Memvalidasi konfigurasi resolved Compose tanpa menampilkan nilai rahasia.
   Validasi berjalan melalui Node pada container sementara tanpa network.
   Database/user/password, JWT, dan secret sesi harus khusus production;
   origin CMS dan prefix Spaces juga harus tepat.
7. Bootstrap PostgreSQL bila belum ada. Database existing yang sehat dipakai
   kembali tanpa recreate otomatis; pergantian image/database adalah pekerjaan
   maintenance tersendiri. Tunggu TCP serta query SQL siap, bukan hanya socket
   sementara saat init PostgreSQL.
8. Menyimpan custom dump `pg_dump` sebelum migration, memeriksa hasil tidak kosong,
   dan memeriksa archive dengan `pg_restore --list`. Backup gagal menghentikan
   deploy sebelum migration. File `.partial` bukan backup yang sudah tervalidasi.
9. Menjalankan committed migration dengan `migrate deploy`, lalu mengganti API
   dan CMS production secara berurutan dan menunggu healthy. Tidak ada `down`
   atau penghapusan volume.
10. Jika gagal setelah swap, mencoba mengembalikan image aplikasi sebelumnya.
    Saat bootstrap pertama, hanya aplikasi baru yang dihentikan/dihapus; database
    dan backup dipertahankan. Workflow tetap gagal meskipun rollback berhasil.
11. Memastikan ID web/gateway/tunnel, aplikasi staging, serta PostgreSQL
    production tetap sesuai, lalu menyimpan manifest berisi SHA, image ID,
    tag sebelumnya, dan lokasi backup.

Healthcheck dan image ID bukan pengganti smoke test. Operator tetap harus
mencatat kandidat yang diuji dan hasilnya sebelum promosi.

## File operasional dan environment

| File VM | Owner / mode |
| --- | --- |
| `/usr/local/sbin/deploy-eth-cms-production` | `root:root 0755` |
| `/etc/sudoers.d/github-runner-deploy-eth-cms-production` | `root:root 0440` |
| `/etc/eth-cms/production/` | `root:root 0700` |
| `/etc/eth-cms/production/cms.compose.yaml` | `root:root 0644` |
| `/etc/eth-cms/production/postgres.env` | `root:root 0600` |
| `/etc/eth-cms/production/api.env` | `root:root 0600` |
| `/etc/eth-cms/production/cms.env` | `root:root 0600` |

`postgres.env` memuat `POSTGRES_DB=eth_apps_production`, user production tersendiri
(misalnya `eth_cms_production`), dan password acak baru. User/password harus
berbeda dari staging. `DATABASE_URL` API harus menunjuk `postgres:5432`, database
production, dan credential yang sama dengan `postgres.env`; encode karakter
khusus pada URL jika ada.

`api.env` memuat `NODE_ENV=production`, `PORT=3001`, `DATABASE_URL`,
`JWT_ACCESS_SECRET` baru minimal 32 byte, serta konfigurasi logging dan Spaces:

```dotenv
LOG_LEVEL=info
LOG_FORMAT=json
LOG_HTTP_BODY=false
SPACES_REGION=sgp1
SPACES_ENDPOINT=https://sgp1.digitaloceanspaces.com
SPACES_BUCKET=cargoindo
SPACES_CDN_BASE_URL=https://cargoindo.sgp1.cdn.digitaloceanspaces.com
SPACES_ARTICLE_PREFIX=articles/production
```

`SPACES_ACCESS_KEY_ID` dan `SPACES_SECRET_ACCESS_KEY` hanya diisi pada file VM.
Bucket/credential Spaces sementara boleh dibagi sesuai keputusan existing;
prefix production wajib berbeda. Jangan menyalin env staging lalu membiarkan
JWT, database, secret sesi, origin, atau prefix staging tetap terpakai.

`cms.env` memuat `NUXT_API_BASE_URL=http://api:3001`,
`NUXT_CMS_ORIGIN=https://cms.ethcargoindo.com`, dan `NUXT_APP_SECRET` baru minimal
32 byte yang berbeda dari staging. Jangan menyimpan nilainya di Git atau log.

## Urutan bootstrap operator

- [x] Pemeriksaan awal operator 29 November: filesystem root 98 GB, terpakai
  50 GB, tersedia 44 GB (54%). Belum ada container project `eth-cms-production`,
  direktori/env/Compose production, helper, atau sudoers production.
  Pemeriksaan berikutnya: RAM total 15 GiB, available 14 GiB, swap 4 GiB,
  4 CPU. API/CMS staging `9b1e7890550c` dan PostgreSQL healthy.
- [x] Operator menjalankan pembuatan env production dengan password database,
  JWT, dan secret sesi acak baru; hanya konfigurasi Spaces dipakai ulang dengan
  prefix `articles/production`. Output mengonfirmasi direktori `root:root 700`
  dan `postgres.env`/`api.env`/`cms.env` masing-masing `root:root 600`.
  Nilai secret tidak ditampilkan. Tidak ada akun, sesi, artikel uji, atau volume
  staging yang disalin. Validasi resolved Compose/env berikutnya sudah lulus.
- [x] Kandidat `9b1e7890550c509ab1bc959987220523197f8c5a` aktif dan healthy
  di staging. Image ID API/CMS sama dengan container aktif; ketiga artifact API,
  migration, dan CMS memiliki label revision exact SHA tersebut. Bukti operator:
  API `sha256:8fe9f698169f3fccb513620390b89e0d6ed8229369e0edc1158ffed7107bf897`,
  migration `sha256:f314c5df47df1e6c7b4d0085d00a57a9b39974a80ba458ae31205b3b74a06513`,
  CMS `sha256:0c4639082f17e3381202aa72e0b8f05e095c144dee0ef125ca387d08733b56fc`.
- [ ] Lengkapi smoke test yang relevan pada kandidat terbaru sebelum promosi.
  Pemeriksaan publik 29 November: health `200/status ok`, login dan list artikel
  `200`; `/api/auth/me` serta `/api/cms/banners` tanpa sesi masing-masing `401`.
  Semua response memiliki `X-Robots-Tag: noindex, nofollow`. Pengujian ini belum
  mencakup refresh/logout, user berizin/tanpa izin, atau upload ulang kandidat ini.
- [x] Helper, Compose, dan sudoers production terpasang. Pemeriksaan operator
  mengonfirmasi `root:root` dengan mode `755`, `644`, dan `440`; ketiga checksum
  cocok source `9b1e789`. Tidak ada bukti deployment production pada langkah ini.
- [x] Validasi sintaks Bash/sudoers dan resolved Compose/env production lulus
  pada VM. Operator mendapat `parsed OK` serta
  `Production environment validated without exposing credentials`; database,
  pemisahan password/JWT/secret sesi, origin, dan prefix diperiksa dengan fungsi
  validator helper. Bagian deployment helper tidak dijalankan.
- [x] Operator menjalankan uji PostgreSQL 17 pada VM menggunakan script exact
  source `9b1e789` dengan checksum sesuai. Custom dump direstore ke database uji
  terpisah dan sentinel terverifikasi; output `PASS PostgreSQL 17 custom
  dump/restore to a separate test database`. Container/data sementara dibersihkan.
- [ ] Tetapkan salinan backup di luar VM, jadwal, retensi, dan prosedur pemulihan
  data production. Backup otomatis helper di luar volume database masih berada
  pada VM yang sama. Uji database sementara belum membuktikan restore data riil.
- [x] Branch `prod` dibuat pada `9b1e7890550c509ab1bc959987220523197f8c5a`, sama
  dengan `staging`, setelah prasyarat VM terverifikasi. Push awal tidak menghasilkan
  run; workflow diregistrasi pada default branch, kemudian dispatch `prod` diterima
  HTTP 204. Run `46265438329` selesai sukses pada 13:04:02 UTC.
  Source aplikasi/dependency
  kandidat sama dengan `e16d74a` yang sebelumnya diuji login/upload oleh operator.
- [x] API GitHub mengonfirmasi run/job deployment sukses. Log helper mencatat
  image ID yang sama dengan artifact staging, backup sebelum migration, migration
  selesai, API/CMS healthy, serta ID staging/web/gateway/tunnel tidak berubah.
  Backup: `/var/backups/eth-cms/production/20261129T130345Z-3429678-9b1e7890550c.dump`.
  Manifest: `/var/lib/eth-cms-deploy/production/manifests/20261129T130345Z-3429678-9b1e7890550c509ab1bc959987220523197f8c5a.json`.
- [x] Operator mengonfirmasi API/CMS `9b1e7890550c` dan PostgreSQL production
  healthy; gateway menjangkau `http://cms-production:3000/api/health` dengan
  `{"status":"ok"}`.
- [x] Kandidat `/etc/eth-cms/production/Caddyfile.candidate` sudah dibuat dengan
  menambahkan host production sebelum catch-all; route existing dipertahankan.
  Snapshot awal berada di `/etc/eth-cms/production/Caddyfile.before-production`.
  Operator mengonfirmasi `Valid configuration` dari Caddy. Warning formatting
  tidak membatalkan validasi; file aktif belum diubah pada langkah kandidat.
- [x] Operator memasang kandidat ke file bind mount aktif dengan mempertahankan
  inode, memvalidasi file aktif, dan reload `SIGUSR1`. Pada 13:18:46 UTC,
  `http://127.0.0.1:8080/api/health` dengan Host production, staging, serta web
  masing-masing merespons HTTP 200 dan `{"status":"ok"}`. Kedua host CMS
  memiliki `X-Robots-Tag: noindex, nofollow`; web tidak memiliki header tersebut.
- [x] Screenshot operator mengonfirmasi Published application route
  `cms.ethcargoindo.com` berhasil ditambahkan dan CNAME dibuat menuju
  `8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com` pada tunnel `ethcargo`.
- [x] Pemeriksaan HTTPS publik production: `/api/health` HTTP 200/status ok,
  `/login` HTTP 200 HTML, `/api/auth/me` serta `/api/cms/banners` tanpa sesi HTTP
  401. Semua response production memiliki `X-Robots-Tag: noindex, nofollow`.
  HTTPS health staging, apex, dan `www` juga HTTP 200/status ok; `www` redirect
  ke apex. Pemeriksaan memakai User-Agent `ETH-staging-verification`.
- [ ] Periksa akun production existing, provision admin/permission/profile bila
  diperlukan, lalu uji login, refresh/logout, dan operasi CMS production.

## Registrasi workflow dan pemicu pertama

Pada bootstrap pertama, API GitHub mengonfirmasi tidak ada run untuk `prod` dan
workflow production belum terdaftar. Pemanggilan `workflow_dispatch` melalui
filename mendapat HTTP 404 karena file belum ada pada default branch `main`.

Commit `9c53e1afc449d81fb27ff11731d9334a9810cd55` menambahkan hanya file
`.github/workflows/deploy-cms-production.yml` yang identik dengan kandidat ke
`main`. Pesan `[skip ci]` dipakai agar push registrasi tidak mendeploy ulang web.
Source aplikasi dan workflow web existing tidak berubah. Setelah registrasi,
workflow berstatus `active`; dispatch dengan `ref=prod` diterima HTTP 204 dan
run pertama memakai exact SHA `9b1e789`, runner `eth-apps-production`.
API juga mengonfirmasi tidak ada run untuk commit registrasi `9c53e1a`, sesuai
penanda skip; workflow web tidak dijalankan oleh commit tersebut.

Untuk kelanjutan, periksa run yang benar-benar terbentuk sesudah push/promosi;
keberadaan branch saja tidak membuktikan job sudah berjalan. Jangan menjalankan
helper manual bersamaan dengan run Actions. Bila perlu dispatch ulang, pastikan
tidak ada run aktif dan head `prod` masih cocok dengan artifact staging.

## Caddy, tunnel, dan hostname production

Blok berikut sudah aktif di Caddy sejak 29 November pukul 13:18:46 UTC,
sebelum catch-all web. Blok CMS staging tetap dipertahankan:

```caddyfile
http://cms.ethcargoindo.com {
    encode zstd gzip
    header X-Robots-Tag "noindex, nofollow"
    reverse_proxy cms-production:3000
}
```

Simpan backup, validasi kandidat, lalu tulis ke file bind mount aktif dengan
mempertahankan inode. Periksa proses Caddy masih `caddy run --config ...`
sebelum reload `SIGUSR1`; admin API existing dimatikan. Jangan recreate gateway
atau tunnel. Prosedur teruji ada di
[deployment CMS](../docs/cms/02-deployment-plan.md#route-caddy-tunnel-dns-dan-access).

Published application route hostname `cms.ethcargoindo.com` pada Named Tunnel
`ethcargo` sudah ditambahkan. Target layanan adalah `http://gateway:80`.
Screenshot operator mengonfirmasi CNAME otomatis menuju
`8bb5451e-3ed3-4047-974d-ca88b4027a30.cfargotunnel.com`; pemeriksaan HTTPS publik
berhasil. Jangan membuat ulang record atau mengganti route/domain layanan lain.

Setelah route tersedia:

```bash
curl --fail --silent --show-error --include --max-time 20 https://cms.ethcargoindo.com/api/health
curl --fail --silent --show-error --dump-header - --output /dev/null --max-time 20 https://cms.ethcargoindo.com/login
```

Kedua pemeriksaan di atas sudah lulus: HTTP 200, header `noindex, nofollow`, dan
health endpoint berstatus `ok`. Uji login dengan akun production yang diprovisi
tersendiri melalui register API dan pemberian `CMS_ACCESS`/AuthorProfile.
Jangan memakai script `staff:create` untuk memberi akses CMS saja.

Uji upload/create production hanya dengan konten pertama yang disetujui untuk
tersimpan; MVP belum menyediakan delete. Pastikan prefix production, sesi host-only,
refresh/logout, dan penolakan user tanpa izin. Artikel tidak otomatis tampil di
website marketing sampai integrasi web dan migrasi konten Fase 6 selesai.

## Provisioning akun CMS production

Utility [`provision-cms-production-user.mjs`](provision-cms-production-user.mjs)
dijalankan operator dengan Node di container API production. Argumennya email,
nama depan, dan nama belakang; password dibaca dari stdin melalui prompt
tersembunyi pada VM, tanpa ditulis ke file, environment, atau argumen proses.
Utility menolak database selain `eth_apps_production` dan mensyaratkan
`LOG_HTTP_BODY=false`.

Akun baru dibuat melalui register API agar hashing/validasi mengikuti aplikasi.
Jika email sudah ada, password diverifikasi melalui login sebelum pemberian
akses. Utility kemudian meng-upsert `CMS_ACCESS` dan profil penulis yang belum
ada dalam satu transaksi; role dan metadata profil existing dipertahankan.
Profil baru memakai slug berbasis UUID, jabatan `Admin CMS`, bio pengelola konten,
dan LinkedIn kosong. Setelah login API dan pembacaan banner terproteksi lulus,
semua refresh session verifikasi dicabut. Output hanya identitas, permission,
slug, dan status pemeriksaan; password maupun token tidak dicetak.

Utility diuji terhadap API aplikasi dan PostgreSQL sementara: registrasi baru,
pengulangan akun existing, penolakan password salah, satu grant/profil, dan
pencabutan sesi verifikasi lulus. Provisioning akun production pada VM masih
menunggu hasil berhasil. Percobaan operator dengan checksum script cocok
berhenti pada `Password harus 8-128 karakter`, sebelum `$connect`, register,
atau pemberian permission. Ulangi dengan prompt tersembunyi yang meminta ulang
input sampai panjangnya sesuai; nilai password tidak perlu dikirim ke chat.
Alur prompt terminal → stdin Docker juga diverifikasi pada container lokal
dengan input fixture. Login browser/refresh/logout tetap diverifikasi setelah
provisioning berhasil. Identitas akun ditentukan operator, bukan disalin dari staging.

## Validasi lokal kandidat automation

```bash
bash -n deploy/deploy-cms-production.sh
visudo -cf deploy/github-runner-cms-production.sudoers
bash deploy/tests/test-cms-production.sh
git diff --check
```

Sebanyak 19 skenario helper lulus dalam sandbox Linux tanpa network dan tanpa
socket Docker host. Helper Bash asli dipakai dengan boundary Docker/Git fake;
ini menguji bootstrap, upgrade, SHA/artifact mismatch, staging tidak sehat,
lock, isolasi env, backup/migration gagal, cleanup bootstrap, serta rollback.
Hasil ini bukan bukti helper sudah dijalankan di VM production.

Custom dump/restore PostgreSQL 17 juga diuji pada container/database sementara
terpisah dengan sentinel yang berhasil dipulihkan. Itu memverifikasi format
backup dan command restore, bukan hasil restore data production yang belum ada.
Jalankan uji restore operator pada salinan backup yang relevan sebelum
menyatakan backup/restore production siap.

## Perpindahan web dari main ke prod

Workflow CMS baru tidak memindahkan workflow web existing. Setelah bootstrap
CMS/API dan pengujian kandidat lulus, siapkan perubahan terkoordinasi:

1. Ubah trigger/guard workflow web dan referensi fetch helper dari `main` ke `prod`.
2. Review dan pasang helper web root-owned yang sesuai sebelum mengaktifkan
   workflow baru. Hentikan sementara push rilis web ke main saat cutover agar
   pemicu main lama tidak menjalankan helper yang sudah mengambil prod.
3. Uji web dari artifact/source production yang disepakati, lalu sesuaikan default
   branch dan branch protection GitHub. Jangan hapus main sebelum cutover selesai.

Target akhir tetap `dev` → `staging` → `prod`; `main` menjadi jalur transisi
web sampai pekerjaan ini selesai. Migrasi branch tidak memindahkan database,
secret, domain, ataupun konten staging secara otomatis.
