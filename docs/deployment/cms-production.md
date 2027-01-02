# Bootstrap dan promosi CMS/API production

**Routing 6 Desember 2026:** `cms.ethcargoindo.com` langsung ke
`http://cms-production:3000`; staging ke `http://cms-staging:3000`. Header noindex
berasal dari CMS. HTTPS login/health/aset dan 401 endpoint terproteksi tanpa sesi
lulus setelah Caddy dihentikan. Lihat [catatan cutover](direct-tunnel-cutover-plan.md).

**Status terbaru, 1 Desember 2026:** launcher sudah dipasang pada keempat entry
point VM. Operator mengonfirmasi promosi `dev` → `staging` → `main` semalam
berhasil tanpa masalah. Rilis CMS/API production tetap berasal dari `main` dan
memakai ulang artifact staging, kemudian workflow melanjutkan deployment web.
Source PR #9/#10 serta batas bukti runtime ada di [ringkasan deployment](../../deploy/README.md).

**Rilis berikutnya:** ikuti [alur rilis terpadu](release-flow.md). Bootstrap pada
VM existing sudah selesai; payload helper/Compose disinkronkan otomatis dari exact SHA
rilis dan CMS dijalankan sebelum web. Pemasangan helper langsung ke entry point
pada bagian riwayat di bawah adalah prosedur legacy, bukan prosedur setelah
bootstrap launcher.

## Persiapan env avatar sebelum merge staging

Fitur profil/avatar menambah satu konfigurasi API, `SPACES_AVATAR_PREFIX`.
Bucket, endpoint, CDN dan credential tetap memakai `SPACES_*` existing; variabel
baru hanya berada di env API privat, bukan `cms.env`, env web, atau GitHub Secret.
Persiapkan **staging lebih dahulu** sebelum pengguna merge PR dev → staging.
Bagian ini memisahkan prosedur operator dari bukti persiapan yang dibagikan.

Pembaruan bukti operator: output yang dibagikan pada sesi persiapan mengonfirmasi
baris `19:SPACES_AVATAR_PREFIX=avatars/staging` pada file staging. Timestamp,
permission file, serta env efektif container baru tidak dicantumkan pada output
tersebut; verifikasi sesudah deployment tetap dilakukan sesuai langkah di bawah.

| Environment | File VM | Nilai |
| --- | --- | --- |
| Staging, dipersiapkan sekarang | `/etc/eth-cms/staging/api.env` | `SPACES_AVATAR_PREFIX=avatars/staging` |
| Production, dipersiapkan terpisah sebelum promosi main | `/etc/eth-cms/production/api.env` | `SPACES_AVATAR_PREFIX=avatars/production` |

Pada VM, setelah memastikan tidak ada deployment yang sedang mengubah
konfigurasi staging, edit file existing sebagai operator:

```sh
sudoedit /etc/eth-cms/staging/api.env
```

Tambahkan satu baris di dekat konfigurasi Spaces; jika key sudah ada, ubah
baris itu tanpa membuat duplikat:

```dotenv
SPACES_AVATAR_PREFIX=avatars/staging
```

Pertahankan `SPACES_ARTICLE_PREFIX=articles/staging` dan seluruh nilai existing.
Production belum diubah pada langkah ini. Cek hanya variabel nonrahasia yang
baru dan permission file, tanpa mencetak seluruh env:

```sh
sudo grep -n '^SPACES_AVATAR_PREFIX=' /etc/eth-cms/staging/api.env
sudo stat -c '%U:%G %a %n' /etc/eth-cms/staging/api.env
```

Hasil yang diharapkan: tepat satu baris `SPACES_AVATAR_PREFIX=avatars/staging`
dan owner/mode `root:root 600`. Jangan membagikan isi lengkap `api.env`.

Tidak perlu restart/recreate sekarang. API staging yang sedang berjalan belum
mendapat env baru sampai container diganti. Helper rilis memakai
`API_ENV_FILE=/etc/eth-cms/staging/api.env` untuk service `migrate` dan `api`,
menjalankan migration dari artifact kandidat, lalu merecreate API/CMS. Jadi
penambahan ini tidak membutuhkan perubahan Compose atau workflow, tetapi
payload helper kandidat **harus memuat klasifikasi recovery untuk
`SPACES_AVATAR_PREFIX`** seperti dijelaskan di bawah. Menambah env saja pada
helper lama menyebabkan preflight ditolak. Perintah `docker restart` sendiri
tidak membaca ulang file env.

Setelah CI/review selesai dan pengguna merge, periksa workflow staging, health,
dan env efektif pada **container API staging**, dengan ID dari label Compose:

```sh
sudo docker ps \
  --filter 'label=com.docker.compose.project=eth-cms-staging' \
  --filter 'label=com.docker.compose.service=api' \
  --format '{{.ID}} {{.Names}} {{.Status}}'
```

Gunakan satu ID API staging yang ditemukan, lalu periksa hanya prefix avatar:

```sh
sudo docker exec ID_API_STAGING printenv SPACES_AVATAR_PREFIX
```

Ganti `ID_API_STAGING` dengan ID pada output sebelumnya. Nilainya harus
`avatars/staging`. Uji login CMS staging → profil → pilih foto → Simpan profil
→ reload, lalu pastikan foto header ikut berubah. URL foto harus berada di
`avatars/staging/<userId>/...`. Uji hapus foto dan fallback inisial. Health
sukses saja belum membuktikan konfigurasi upload; prefix divalidasi saat aksi
upload/cleanup. Guard recovery membatasi prefix ketika membandingkan konfigurasi
rilis, tetapi tidak menggantikan uji upload/cleanup atau menjadi validasi startup
aplikasi.

Rilis fitur ini juga membawa migration avatar dan riwayat slug penulis. Ikuti
[checklist migration sebelum rilis](release-flow.md#checklist-migration-sebelum-rilis)
dan catatan hasil tes di [README API](../../apps/api/README.md#slug-penulis-yang-dapat-diubah).
Tes akhir lokal slug/redirect sudah lulus pada 23 Desember 2026; lihat
[hasil verifikasi](../cms/05-profile-slug-verification.md). Penyiapan env dan tes
lokal tetap terpisah dari hasil CI PR, review kompatibilitas rollback, dan
penerimaan fitur sesudah deployment staging.

### Kegagalan guard avatar dan percobaan berikutnya

Rilis staging `ec0989e561933b76b9e984a7037b600491643742` berhenti di preflight
dengan `credential or unclassified environment change requires maintenance:
SPACES_AVATAR_PREFIX`, lalu `baseline configuration is not reproducible`.
Env operator sudah benar; classifier helper lama belum mengenali key baru.
Kegagalan ini terjadi sebelum build, migration dan swap aplikasi. Output
operator sesudahnya menunjukkan API/CMS masih memakai image `fcd79efe93a0`
dan healthy; PostgreSQL juga healthy. Ini bukti layanan lama tetap berjalan,
bukan bukti fitur avatar sudah dirilis atau rollback live sudah diuji.

Perbaikan source pada `deploy/release/lib/common.sh` mengizinkan key ini hanya
untuk service API: `avatars/staging` pada staging dan `avatars/production` pada
production. Key boleh belum ada pada versi lama; penambahan atau penghapusannya
dapat dibandingkan tanpa menganggapnya rotasi credential. Setiap nilai yang
ada pada baseline maupun kandidat harus persis sesuai environment. Prefix salah,
perubahan credential Spaces dan key tak dikenal tetap memerlukan maintenance.

Sebelum mencoba rilis berikutnya:

1. Jalankan [suite recovery lokal](../../deploy/tests/README.config-recovery.md)
   dan review perubahan helper, tes serta dokumentasi di `dev`.
2. Promosikan perbaikan melalui PR `dev` → `staging`, dengan review dan merge
   oleh pengguna. Workflow harus memakai **SHA staging baru yang memuat
   perbaikan**. Rerun workflow SHA `ec0989e…` tetap memakai payload immutable
   lama dan akan menemui guard yang sama.
3. Pertahankan `SPACES_AVATAR_PREFIX=avatars/staging` pada env staging. Jangan
   menghapus flag recovery, journal atau snapshot, mengubah baseline, atau
   merecreate container manual sebagai jalan pintas. Perubahan helper ini
   dibundel dari SHA rilis; tidak perlu memasang ulang launcher/sudoers.
4. Setelah workflow baru berhasil, lakukan pemeriksaan health, env efektif,
   upload/hapus avatar dan slug/redirect sesuai runbook di atas. Penerimaan VM
   tetap terpisah dari kelulusan fixture lokal. Production dipersiapkan dan
   dipromosikan terpisah setelah staging diterima.

## Konfigurasi API remittance dan Google sebelum rilis

Review classifier recovery pada SHA rilis **sebelum** provisioning. Operator
menyiapkan hanya `/etc/eth-cms/<scope>/api.env` yang root-owned `0600`, bukan env
CMS, CRM, web, atau PostgreSQL. Job migration memakai env API yang sama.

| Key | Staging | Production (setelah staging diterima) |
| --- | --- | --- |
| `SPACES_REMITTANCE_PREFIX` | `remittance/staging` | `remittance/production` |
| `SPACES_REMITTANCE_LOGO_PREFIX` | `remittance-provider-logos/staging` | `remittance-provider-logos/production` |
| `GOOGLE_WEB_CLIENT_ID` | Web OAuth Client ID yang disetujui untuk staging | Web OAuth Client ID yang disetujui untuk production |

Gunakan satu audience literal dengan suffix `.apps.googleusercontent.com` yang
cocok dengan client aplikasi, tanpa URL, spasi, daftar, atau client secret.
Jika Google belum dikonfigurasi, hilangkan key, jangan isi dengan nilai kosong.
Periksa kebijakan bucket secara terpisah: prefix proof tetap privat dan berbeda
dari prefix logo publik. Validasi bentuk ID dan prefix di helper tidak membuktikan
client OAuth yang benar atau kebijakan akses bucket.

Sebelum mengedit env, gunakan window operator dan global lock rilis yang sudah
ada. Pastikan tidak ada swap tertunda dan baseline punya snapshot `current`
yang terverifikasi, atau model lama yang masih dapat direkonstruksi tanpa
menebak env runtime. Pertahankan salinan privat env lama dan exact image lama.
Jangan mencetak env atau resolved Compose; jangan mencampur perubahan
credential storage/JWT atau key lain yang belum direview. Jika baseline tidak
dapat dibuktikan, berhenti tanpa recreate manual atau menonaktifkan guard.

Gunakan workflow normal dengan SHA staging yang memuat classifier ini. Sesudah
rilis, periksa health, status `accepted`, dan tidak adanya journal tertinggal.
Review fitur Google serta akses storage staging secara terpisah sebelum
menyiapkan production. Jika swap gagal, recovery memakai env efektif snapshot
dan tidak mengganti file operator baru; hasil replay yang sukses tetap bukan
rilis sukses.

## Aktivasi kurs estimasi RMB

**Status terbaru, 7 Desember 2026 pukul 10.08.11 WIB:** operator mengaktifkan
`RMB_RATE_SCHEDULER_ENABLED=true` pada env API production, membuat backup
`/etc/eth-cms/production/api.env.before-enable-rmb-20261207T030808960477270`,
dan recreate hanya API production memakai image aktif. Output runtime
mengonfirmasi deployment `production`, scheduler `true`, key configured dan
health OK. Staging tetap scheduler `false` dengan key kosong.

Budget production `89422d1d-933f-4ae6-a293-74c2ad637a61` dibuat untuk periode
operasional aplikasi 1 Desember 2026 00.00 WIB sampai 1 Januari 2027 00.00 WIB
(`2026-11-30T17:00:00Z` sampai `2026-12-31T17:00:00Z`). Pengguna melaporkan
pemakaian bulan ini 4 hit, dicatat sebagai externalUsed 4; saat provisi,
attemptsUsed 0, limit 100, exhausted false, sisa 96. Periode kalender aplikasi
ini bukan bukti tanggal reset provider yang telah diverifikasi.

Slot berikutnya setelah aktivasi adalah 7 Desember 11.00 WIB; keberhasilan
pengambilan otomatis pertama **belum diverifikasi**. Jadwal 09.00 yang terlewat
tidak dikejar. Periksa log `rmb_rate.attempt_finished`, ledger dan waktu sumber
setelah slot tersebut. Waktu perubahan margin hanya berubah saat staf menyimpan
margin, bukan saat job memperbarui sumber. Budget periode berikutnya perlu
dipersiapkan sebelum 1 Januari; aplikasi belum memprovisi periode otomatis.

**Riwayat VM, 5 Desember 2026:** operator memasang env API staging dan production,
kemudian recreate masing-masing API memakai image aktif `6fc01df182ce`.
Staging: deployment `staging`, scheduler `false`, key kosong, health OK.
Production: deployment `production`, scheduler `false`, header `x-api-co-id`,
key terpasang secara privat, health OK. Tidak ada aktivasi otomatis.

Satu request bootstrap production berhasil mengambil CNH TT Counter sell
`2836.18`, waktu sumber `2026-12-05T00:00:58.000Z`, lalu operator menyimpannya
tanpa mengubah margin. Margin production tetap 90/version 1, kurs estimasi
`2926.18`, berlaku sampai `2026-12-08T00:00:58.000Z` (8 Desember 07.00 WIB).
Public BFF production `/api/rmb-rate` terverifikasi HTTP 200 dengan nilai tersebut.
Operator kemudian mengisi fixture staging dari sumber yang sama tanpa request
provider dan tanpa mengubah margin. Staging tetap scheduler `false`, key kosong,
margin 90; public BFF kedua environment terverifikasi HTTP 200 dengan kurs
estimasi `2926.18` dan masa berlaku yang sama. Data staging adalah fixture,
bukan sinkronisasi otomatis dengan production.
Request bootstrap ini merupakan pemakaian di luar ledger, untuk direkonsiliasi
dengan dashboard sebelum mengaktifkan scheduler. Periode reset belum diketahui.
Pada tahap bootstrap 5 Desember, scheduler kedua environment masih nonaktif:
ketersediaan sumber awal tidak membuktikan pembaruan otomatis sudah aktif.
Tanpa pembaruan sumber awal tersebut mencapai
batas 72 jam pada 8 Desember 2026 pukul 07.00.58 WIB.

Tahap API dapat dirilis dengan scheduler disabled, melalui migration additive
sebelum startup API. Jangan aktifkan scheduler atau pasang key di staging,
CMS, ataupun web. Compose existing memuat env API melalui `API_ENV_FILE`;
tidak perlu port, network, atau service baru. Simpan konfigurasi production
hanya di `/etc/eth-cms/production/api.env` yang root-owned.

**Preflight lokal terverifikasi 4 Desember 2026:** key akun yang digunakan
berhasil dengan header `x-api-co-id`; pengujian `x-api-key` mendapat 401.
Total dua request diagnosis dilakukan di luar ledger. Rekonsiliasikan dengan
pemakaian Postman dan dashboard akun; jangan mengulang uji header hanya karena
rilis baru. Snapshot hasilnya hanya disimpan di database development, bukan VM.
Pada 5 Desember, periode reset dan pemakaian aktual akun masih belum diketahui;
konfigurasi awal production tetap scheduler disabled sampai budget siap.

Env lokal tidak ikut push/deployment. Ubah hanya field fitur di file API VM,
pertahankan konfigurasi database/auth/storage existing, dan jangan mencetak key:

| File VM | Deployment env | Scheduler saat persiapan | Key |
| --- | --- | --- | --- |
| `/etc/eth-cms/staging/api.env` | `staging` | `false` | Kosong |
| `/etc/eth-cms/production/api.env` | `production` | `false`, lalu `true` setelah budget siap | Key privat di file VM |

`API_CO_ID_AUTH_HEADER=x-api-co-id` pada kedua environment. Menyimpan key atau
mengubah header tidak membuat request kurs pertama. Setelah perubahan env,
recreate hanya service API environment tujuan memakai image aktif dan prosedur
lock yang berlaku, lalu periksa health. Jangan mengganti image, database,
gateway, atau tunnel untuk menerapkan env.

1. Verifikasi periode reset dan pemakaian akun yang sebenarnya. Dengan scheduler
   tetap disabled, lakukan satu preflight provider terkontrol dengan satu header
   yang dipilih. Rekonsiliasi hit tersebut sebagai pemakaian luar ledger, termasuk
   jika gagal; jangan menyalin key, header lengkap, atau body ke log/laporan.
   Dokumentasi provider mencantumkan endpoint Deprecated. Header akun telah
   terverifikasi secara lokal seperti catatan di atas; periode reset dan
   pemakaian dashboard masih perlu direkonsiliasi sebelum aktivasi otomatis.
2. Provisi periode aktif (dan periode berikutnya sebelum reset) dengan
   [CLI budget](../../apps/api/README.md#operasional-budget-dan-rilis). Pada image
   runtime production yang sudah dirilis, operator dapat memakai executable
   `node dist/rmb-rate/configure-rmb-rate-budget.js` dalam container API dengan
   tiga argumen yang sama. Pastikan target database production benar.
3. Setelah preflight diterima, set `RMB_RATE_DEPLOYMENT_ENV=production`, header
   terverifikasi dan key privat, lalu `RMB_RATE_SCHEDULER_ENABLED=true`.
   Terapkan env dengan recreate API melalui prosedur operasi/rilis yang berlaku;
   restart container saja tidak membaca ulang env file. Pantau ledger dan
   freshness setelah slot berikutnya; tidak ada fetch langsung saat startup.
4. Jika 429, periksa pemakaian akun dan hentikan pengambilan ekstra; CLI tidak
   membuka periode yang exhausted. Jika aktivasi harus dibatalkan, kembali ke
   disabled dan recreate API. Rollback image mempertahankan migration, margin,
   snapshot, dan ledger; jangan drop tabel atau reset kuota.

## Aktivasi perbaikan promosi merge PR

Bagian ini menyimpan riwayat perbaikan sebelum launcher. Instalasi langsung
helper ke entry point dan nama workflow CMS terpisah pada langkah di bawah
tidak dipakai untuk rilis rutin setelah migrasi launcher.

**Aktivasi terverifikasi operator, 30 November 2026:** helper baru memiliki
checksum `cea846ae7592b8258406c9fc7f8a19e6bc0ece72f3963cda86ae005e18df656c`
dan mode `root:root 755`. CMS/API production kemudian terkonfirmasi healthy
dengan image `6dac0ca92e51`, sama dengan staging. Snapshot `642a600` dan
`6dac0ca92e51` mendahului rilis launcher terakhir. Penerimaan artikel web dicatat di
[ringkasan deployment](../../deploy/README.md).

Helper baru menerima exact SHA pemicu `main`, lalu membaca label revision dari
image ID API yang sedang healthy di staging. Commit artifact harus tersedia di
Git dan menjadi ancestor `staging` serta commit production. Seluruh Git tree
artifact dan production wajib sama, termasuk dependency dan file deployment.
Helper tidak memilih artifact dari head staging yang mungkin sudah maju.

Image API, migration, dan CMS tetap memakai tag serta label revision SHA staging.
Ketiga artifact wajib tersedia; image ID API/CMS harus cocok dengan container
staging aktif. Guard head `main`, helper/Compose terpasang, lock, env, backup,
migration, dan rollback tetap berlaku. Manifest mempertahankan `sourceSha`
sebagai SHA production dan menambahkan `artifactSourceSha` serta `sourceTree`.

Error lama `requested production source is not in staging history` terjadi karena
helper memeriksa apakah commit merge baru di `main` adalah ancestor staging.
Kesamaan isi file tidak memenuhi pemeriksaan tersebut. Mengulang workflow dengan
helper lama menghasilkan error yang sama; menghapus ancestry check saja masih
menyisakan ketidakcocokan tag/label image berdasarkan SHA merge.

Urutan aktivasi operator, satu operasi VM per giliran dan periksa output:

1. Promosikan perbaikan melalui PR `dev` → `staging`. Tunggu CMS staging sukses
   dan uji kandidat. Helper staging serta Compose tidak berubah oleh perbaikan ini.
2. Setelah staging disetujui, pengguna merge PR `staging` → `main`. Workflow web
   tetap dapat berjalan sendiri. CMS production yang masih memakai helper lama
   dapat gagal pada preflight; jangan menganggap production sudah diperbarui.
3. Pastikan run deployment selesai. Fetch `main` memakai deploy key read-only
   existing dengan SSH 443, tanpa pull/reset checkout VM atau mengubah Caddyfile.
   Catat exact SHA `origin/main` yang memuat perbaikan dan cocokkan source dengan PR.
4. Ambil helper dari exact SHA tersebut ke file sementara root-owned. Validasi
   `bash -n`, catat SHA-256, dan backup helper production yang terpasang. Ambil lock
   CMS production, CMS staging, lalu web dengan urutan yang sama dengan helper.
   Pasang **hanya** helper production ke `/usr/local/sbin/deploy-eth-cms-production`
   sebagai `root:root 0755`; validasi sintaks, owner/mode, serta kesamaan byte
   dengan source. Lepaskan lock setelah pemasangan selesai. Compose, sudoers,
   env, database, Caddy, dan tunnel tidak memerlukan perubahan untuk perbaikan ini.
5. Jalankan `Deploy CMS production to VM` pada **head `main` terbaru**. Re-run
   lama tetap membawa `GITHUB_SHA` lama dan ditolak jika `main` sudah maju.
   Jangan menjalankan helper manual bersamaan dengan workflow.
6. Periksa log kedua SHA dan tree yang sama, backup sebelum migration, health
   CMS/API, serta manifest `sourceSha`/`artifactSourceSha`/image ID. Verifikasi
   image ID production cocok staging dan health HTTPS kedua environment.

Jika source tree tidak cocok, helper berhenti sebelum menyentuh database atau
mengganti container production. Deploy dan uji source yang sesuai di staging;
jangan me-retag image untuk menyamarkan label revision. Commit docs-only yang
ikut masuk production juga mengubah tree; dispatch staging bila filter path
belum membangun kandidat tersebut.

Verifikasi lokal perbaikan mencakup 32 skenario sandbox, termasuk merge commit
berbeda SHA dengan tree identik, upgrade/rollback merge, penolakan tree/history/
revision/image yang salah, serta manifest kedua SHA. Uji dump/restore memakai
PostgreSQL 17 terpisah. Hasil lokal tidak membuktikan helper baru sudah aktif di VM.

**Bagian berikut adalah catatan bootstrap 29 November dan belum seluruhnya
diperbarui untuk jalur `main`.** Perintah atau asumsi yang menyebut branch
`prod` adalah riwayat; jangan jalankan sebagai prosedur rilis baru.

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
auth/banner tanpa sesi HTTP 401. Provisioning akun Baariq Ayumi sudah berhasil:
`CMS_ACCESS`, profil penulis, login API, dan akses baca banner terproteksi
terverifikasi. Login browser, sesi, serta upload/create production belum diuji. Ikuti status terbaru di
[deployment CMS](../cms/02-deployment-plan.md). Operator menjalankan command
VM satu langkah per giliran; agent tidak mengambil akses SSH.

## Riwayat bootstrap: batas layanan dan branch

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

Website marketing dirilis dari `main` dengan helper web existing. Rilis CMS/API
melalui `prod` tidak mengganti web, gateway, tunnel, atau database staging. Jangan mengambil alih
`api.ethcargoindo.com`, yang masih dipakai layanan sebelumnya.

## Apa yang dilakukan helper production

[`deploy-cms-production.sh`](../../deploy/release/deploy-stack.sh) menerima satu exact commit
SHA melalui stdin dan menolak argumen. Workflow
[`Release production to VM`](../../.github/workflows/deploy.yml)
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

Checksum source yang sudah dicocokkan operator pada bootstrap/provisioning:

| File | Source | SHA-256 |
| --- | --- | --- |
| Helper production | `9b1e789` | `417da7e9e1d12834f690b16bacf57a6f56a1afb5bb7aa551bb029fda01b37678` |
| Compose bersama | `9b1e789` | `5bcc27c5f54c54eb0ceeffd2f2d7cc68466ed14faffa3fd4219589a36c99b97e` |
| Sudoers production | `9b1e789` | `bfd94fd69ab576997c02e593fdc26b06484edf3a6d711145be7041a16360bc03` |
| Utility provisioning | `2e14e64` | `710de6352109d1689b0a08834a6bb6a0f3ecb318255f0c3f48f6aaf77b3ba5dd` |

Tabel ini adalah snapshot source rilis yang telah dipasang/dijalankan. Untuk
release berikutnya, periksa ulang kesesuaian source dan salinan root-owned;
hash lama bukan pengganti review file baru.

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
SPACES_AVATAR_PREFIX=avatars/production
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
- [x] Operator menjalankan utility provisioning dengan checksum sesuai. Akun
  Baariq Ayumi memiliki `CMS_ACCESS`, profil penulis, `loginApi: OK`, dan
  `cmsAccess: OK`; detail bukti ada pada bagian provisioning di bawah.
- [ ] Uji login browser, refresh/logout, isolasi sesi, dan upload/create konten
  production yang memang disetujui. Sukses utility API belum mencakup uji ini.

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

## Riwayat Caddy, tunnel, dan hostname production — 29 November

Bagian ini menyimpan konfigurasi sebelum cutover; jangan memasang ulang Caddy.
Blok berikut pernah aktif sejak 29 November pukul 13:18:46 UTC,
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
[deployment CMS](../cms/02-deployment-plan.md#route-caddy-tunnel-dns-dan-access).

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

Utility [`provision-cms-production-user.mjs`](../../deploy/install/provision-cms-production-user.mjs)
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
pencabutan sesi verifikasi lulus. Alur prompt terminal → stdin Docker juga
terverifikasi pada container lokal dengan input fixture.

### Hasil provisioning pada VM — 29 November 2026

| Pemeriksaan | Bukti operator |
| --- | --- |
| Identitas | Baariq Ayumi, email sesuai pilihan operator |
| Source utility | `2e14e643de594e86bb7d47745fa5d5ac1433d5c1:deploy/provision-cms-production-user.mjs` |
| SHA-256 utility | `710de6352109d1689b0a08834a6bb6a0f3ecb318255f0c3f48f6aaf77b3ba5dd` — hasil pemeriksaan `OK` |
| Permission | `CMS_ACCESS` |
| AuthorProfile slug | `author-a1c9a905-ba09-41ed-a0f6-b20175884ca7` |
| Autentikasi API | `loginApi: "OK"` |
| Pembacaan CMS terproteksi | `cmsAccess: "OK"` melalui GET `/cms/banners` |
| Browser production | Belum dilaporkan login dengan akun ini |

Percobaan awal berhenti pada validasi `Password harus 8-128 karakter`, sebelum
`$connect`, register, atau pemberian permission. Operator kemudian mengulang
melalui prompt tersembunyi yang meminta ulang input bila panjangnya belum sesuai.
Percobaan berikutnya selesai dengan hasil pada tabel. Tidak perlu membuat ulang
akun ini sebagai prasyarat pengujian browser.

`loginApi: OK` berarti autentikasi email/password melalui API internal berhasil,
dan `/auth/me` mengembalikan permission CMS serta profil penulis. `cmsAccess: OK`
berarti pembacaan daftar banner yang membutuhkan permission juga berhasil.
Utility mencabut refresh session verifikasi sebelum keluar; ini bukan sesi cookie
browser. Belum ada bukti login BFF Nuxt, refresh halaman, logout UI, upload media,
atau publikasi artikel production pada checkpoint ini.

Nama/slug dipakai sebagai referensi operasional. Password, access token, refresh
token, hash password, dan isi file env tidak dicatat dalam dokumentasi. Identitas
akun dipilih operator; data dan sesi staging tidak disalin ke production.

### Mengulang utility bila diperlukan

Command berikut adalah referensi untuk operator; provisioning akun saat ini sudah
berhasil. `2e14e64` adalah revisi utility operasional, sedangkan source artifact
API/CMS yang aktif tetap `9b1e789`. Command tidak membangun ulang atau mendeploy
aplikasi. Object Git utility sudah tersedia di `/opt/eth-web` dari fetch sebelumnya;
untuk VM baru, fetch source melalui deploy key read-only SSH 443 dahulu.

```bash
sudo bash <<'SH'
set +x
set -euo pipefail
umask 077

revision='2e14e643de594e86bb7d47745fa5d5ac1433d5c1'
script="$(mktemp /tmp/eth-cms-provision.XXXXXX)"
trap 'rm -f -- "$script"; unset cms_password' EXIT

runuser -u ethapps -- env -i HOME='/home/ethapps' PATH='/usr/bin:/bin' \
  git -C /opt/eth-web show "$revision:deploy/provision-cms-production-user.mjs" \
  > "$script"
printf '%s  %s\n' \
  '710de6352109d1689b0a08834a6bb6a0f3ecb318255f0c3f48f6aaf77b3ba5dd' \
  "$script" | sha256sum --check

IFS= read -r -p 'Email production: ' account_email < /dev/tty
IFS= read -r -p 'Nama depan: ' account_first_name < /dev/tty
IFS= read -r -p 'Nama belakang: ' account_last_name < /dev/tty
while true; do
  IFS= read -r -s -p 'Ketik password 8-128 karakter, lalu Enter: ' cms_password < /dev/tty
  printf '\n' > /dev/tty
  if (( ${#cms_password} >= 8 && ${#cms_password} <= 128 )); then
    break
  fi
  printf 'Input belum sesuai. Silakan ketik ulang.\n' > /dev/tty
done

printf '%s' "$cms_password" | docker exec -i -w /app \
  eth-cms-production-api-1 node --input-type=module -e "$(cat "$script")" \
  "$account_email" "$account_first_name" "$account_last_name"
SH
```

Untuk email existing, utility memerlukan password akun yang benar, tidak mereset
password, dan mempertahankan profil yang sudah ada. Jika gagal setelah register
berhasil, akun bisa sudah tersimpan meskipun grant/profil belum lengkap. Periksa
output tahap kegagalan dan ulangi dengan email/password yang sama; jangan membuat
akun pengganti hanya untuk mengatasi error provisioning.

## Riwayat handoff setelah provisioning production

Bootstrap aplikasi, routing, HTTPS, dan akses API admin sudah terverifikasi.
Penerimaan Fase 5 belum lengkap. Lanjutkan satu operasi VM per giliran:

1. **Uji login browser production.** Buka `https://cms.ethcargoindo.com/login`,
   login dengan akun operator, lalu pastikan dashboard dan `/api/auth/me` berhasil.
   Refresh halaman, logout, kemudian pastikan route terproteksi meminta login dan
   `/api/auth/me` tanpa sesi kembali 401. Hasil pengujian browser belum dicatat.
2. **Ambil backup sesudah provisioning.** Dump yang tercatat pada 13:03:45 UTC
   dibuat sebelum migration dan sebelum akun ini diprovisi. Dump itu tidak
   mencakup akun/profile production terbaru. Buat dan validasi backup baru,
   uji restore ke database sementara, lalu tetapkan salinan di luar VM, jadwal,
   serta retensi. Jangan mencetak isi dump atau credential saat melaporkan hasil.
3. **Uji konten production yang disetujui.** Gunakan banner/artikel pertama yang
   memang akan disimpan, bukan konten dummy karena MVP belum menyediakan delete.
   Verifikasi upload memakai `articles/production`, URL media dapat dibuka,
   dan artikel muncul pada read API beserta kategori/tag/banner/penulisnya.
   Sukses GET banner pada utility tidak membuktikan upload atau create berhasil.
4. **Lengkapi pengujian sesi dan kegagalan.** Periksa cookie host-only/HttpOnly/
   Secure, isolasi staging–production, user tanpa `CMS_ACCESS` ditolak, serta
   penanganan error. Rollback helper lulus sandbox; simulasi rollback pada VM
   dengan aplikasi/DB nyata belum tercatat. Cloudflare Access staging tetap
   ditunda sesuai keputusan operator, bukan dianggap sudah aktif.
5. **Siapkan web staging dan transisi branch secara terpisah.** CMS/API sekarang
   memakai `prod` dan web memakai `main`. Lihat usulan penyatuan ke `main` di
   [rencana web staging](../web-staging-plan.md).
6. **Mulai Fase 6 setelah penerimaan CMS.** Migrasi tujuh artikel lama dan integrasi
   read API ke daftar/detail/pencarian/sitemap web belum dikerjakan. Website
   marketing saat ini tetap memakai katalog lokal.

## Validasi lokal kandidat automation

```bash
find deploy/release -name '*.sh' -exec bash -n {} \;
visudo -cf deploy/sudoers/github-runner-cms-production.sudoers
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
backup dan command restore, bukan hasil restore data production saat ini.
Akun admin sekarang sudah diprovisi; backup sesudah provisioning masih perlu dibuat.
Jalankan uji restore operator pada salinan backup yang relevan sebelum
menyatakan backup/restore production siap.

## Riwayat rencana penyatuan branch production

Jalur operasional CMS/API tetap `prod` sampai cutover selesai dan terverifikasi.
Usulan memindahkan sumber rilis CMS/API ke `main` serta urutan cutover ada di
[rencana web staging](../web-staging-plan.md). Identitas runtime production
tetap sama selama penyatuan branch.
