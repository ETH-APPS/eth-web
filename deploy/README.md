# Deployment ETH Cargo

## Routing aktif — 6 Desember 2026

Named Tunnel `ethcargo` langsung menuju web, CMS, dan CRM pada network
`eth-web_default`. Ketujuh route aktif sudah dipindah operator; route
`revamp-preview.ethcargoindo.com` dihapus atas keputusan pengguna. Caddy sudah
dihentikan dan container `eth-web-gateway-1` dihapus. Seluruh 37 pemeriksaan
HTTPS setelah penghentian lulus, termasuk artikel, aset, sitemap/canonical,
noindex, 401 CMS tanpa sesi, dan redirect `www` dengan path/query utuh.

Rilis [staging PR #50](https://github.com/ETH-APPS/eth-web/pull/50) memakai source
`a3a06f7d89c673405259152a6d60dcfd1a822977`; [production PR #51](https://github.com/ETH-APPS/eth-web/pull/51)
memakai source `d063b1d0884d380e01fea8972ed1cfe2e555757b`. Kedua workflow sukses.
CMS/API dan CRM production memakai artifact staging; web production dibangun
dari source main. Kesamaan tree source tidak berarti SHA/tag runtime sama.

Noindex berasal dari aplikasi CMS/CRM dan build web staging
`NUXT_NOINDEX=true`; web production tetap tanpa noindex. Helper memeriksa
container langsung. Tool storage VM dipasang dari SHA production dan dry-run
sebelum/sesudah penghentian lulus tanpa kandidat cleanup. Root Compose VM sudah
mengikuti SHA production, file Caddy aktif dihapus, dan konfigurasi lama disimpan
di `/var/backups/eth-caddy-retired/20261206.O2fyhz`. Lihat
[catatan cutover dan target route](direct-tunnel-cutover-plan.md).

**Diperbarui 6 Desember 2026 (WIB).** Dokumen ini menjadi sumber
utama status layanan dan alur rilis. Peta dokumentasi ada di
[docs/README.md](../docs/README.md), konfigurasi web staging di
[docs/web-staging-plan.md](../docs/web-staging-plan.md), dan detail CMS production
di [cms-production.md](cms-production.md).

## CRM — staging dan production sudah dapat diakses

CI/CD CRM disiapkan untuk `crm-staging.ethcargoindo.com` dan
`crm.ethcargoindo.com`, dengan check PR, build staging, promosi image staging
yang sama ke production, rollback, dan retensi storage. Langkah CRM berada
sesudah web dan hanya aktif jika marker provisioning environment sudah dibuat
operator. Pada 3 Desember, update tool storage dan bootstrap dua launcher CRM
sudah diterima dari output VM; dry-run lulus dengan ruang 40,53 GiB dan tidak
ada kandidat cleanup. Dua route CRM sudah diterapkan dengan reload SIGUSR1;
pemeriksaan gateway pada web/CMS kedua environment semuanya HTTP 200.
Override HTTP/2 sudah diaktifkan pada
3 Desember 12.03 WIB; empat koneksi tunnel terdaftar memakai HTTP/2. CRM staging
sudah dapat diakses: halaman dan health HTTPS HTTP 200 dengan TLS valid.
Pengguna kemudian mengonfirmasi production berhasil. Pemeriksaan 4 Desember
mendapat HTTP 200 pada halaman dan health CRM production, TLS valid, serta body
health status ok. Log deploy/image ID VM production belum diberikan. Pengguna
melaporkan error Cloudflare sesekali (diduga 1033); seluruh 15 sampel halaman
web/CMS/CRM dari luar saat diagnosis lulus, sehingga log VM terbaru masih
diperlukan. Baca [progres dan diagnosis CRM](crm.md).

**Aktivasi dilanjutkan:** pengguna semula menunda perubahan tunnel hingga
3 Desember pukul 12.00 WIB, kemudian meminta mulai sekarang setelah persiapan
file selesai. Restart Named Tunnel sempat memulihkan HTTPS
website utama, tetapi log berikutnya menunjukkan timeout QUIC berulang, sehingga
koneksi belum dinyatakan stabil hanya dari restart QUIC. Aktivasi HTTP/2 pada
12.03 WIB sudah menghasilkan empat koneksi dan pre-check PASS. Pemeriksaan HTTPS
website utama dari luar mendapat HTTP 200 dengan TLS valid; output pemantauan
berikutnya tidak menunjukkan timeout/reconnect baru. Route Caddy CRM sudah
diterima dan bootstrap CRM sudah diikuti konfirmasi akses publik. Gangguan
sesekali yang dilaporkan pada 4 Desember belum diketahui penyebab akhirnya.

## Status VM dan lifecycle storage — 2 Desember 2026

Lifecycle storage tahap pertama sudah dipasang dan penghapusan otomatis sudah
diaktifkan (`enabled=true`). Cleanup manual menghapus 115 image dan 102 worktree
serta mengarsipkan 5 manifest. Ruang kosong naik dari **22,68 GiB ke 65,09 GiB**.
Dry-run ulang tidak menemukan kandidat. Container yang wajib sehat lulus cek,
image migration aktif dan rollback masih tersedia, dan operator mengonfirmasi
health HTTPS web/CMS kedua environment.

**Pembaruan 3 Desember:** timer harian sudah terbukti menjalankan maintenance
mode APPLY pada 03.15.01–03.15.04 WIB dan service selesai sukses. Tidak ada
kandidat cleanup (`images=0 worktrees=0 manifests=0`). Saat run itu tersedia
45,46 GiB dan 5.139.481 inode bebas, sebelum maupun sesudah maintenance. Jadwal
berikutnya 4 Desember pukul 03.15 WIB. Bukti lengkap ada di
[hasil timer harian](storage-lifecycle.md#hasil-timer-harian--3-desember-2026).

Cleanup otomatis setelah rilis staging juga sudah terbukti di log
PR #24: mode APPLY 14 detik, 5 image dan 4 worktree dihapus, 1 manifest diarsipkan;
ruang kosong naik dari 57,54 ke 60,42 GiB. Snapshot image, Docker storage, dan bukti penerimaan ada di
[runbook lifecycle storage](storage-lifecycle.md#status-vm--2-desember-2026).
Catatan promosi patch pada 2 Desember masih menunggu main. Pada 3 Desember,
pengguna mengonfirmasi promosi staging ke main dan VM mencatat SHA
`839c53368483589ac66d324628d648d24feeaa32`. Policy VM dan status promosi source
adalah dua hal terpisah.

## Riwayat rilis launcher — 1 Desember 2026

**Launcher sudah aktif di VM.** Output operator pada 30 November mengonfirmasi
keempat entry point memiliki checksum launcher yang sesuai dan mode `root:root 755`.
Pada 1 Desember, operator mengonfirmasi promosi `dev` → `staging` → `main`
semalam berhasil tanpa masalah pada kedua environment.

Snapshot source rilis yang tercatat di Git lokal:

| Source | Exact SHA | Keterangan |
| --- | --- | --- |
| Kandidat `dev` | `02bcd51244e422510e8a844bc02a41314367f84e` | Implementasi launcher dan workflow terpadu. |
| `staging` | `088027046569c852be358d8a64f89ce14cea0f61` | Merge PR #9 dari `dev`. |
| `main` | `3b9485899fdb0ebcf4ef7a553a7c8b94fa69176f` | Merge PR #10 dari `staging`. |

Ketiga source memiliki Git tree identik:
`777c67b5e05cda99cc21cc97a9949c0637804898`. SHA di tabel adalah identitas source,
bukan snapshot baru image/container VM. Status keberhasilan rilis bersumber dari
konfirmasi operator; image ID, tag runtime, dan log Actions rilis terakhir belum
diinspeksi ulang dalam pembaruan dokumentasi ini.

Rilis berikutnya mengikuti [alur rilis terpadu](release-flow.md): launcher
mengambil helper dan Compose dari exact SHA pemicu secara otomatis, lalu
menjalankan CMS/API sebelum web. Bootstrap tidak perlu diulang pada PR rutin.
Pemasangan helper manual pada catatan di bawah adalah riwayat alur legacy.

## Insiden disk penuh dan pemulihan — 1 Desember 2026

**Snapshot awal 2 Desember, sebelum pemasangan:** root filesystem 79%
terpakai dengan sekitar 21 GB tersedia; Docker menyimpan 136 image. Web
production memakai `bed99619a079`, web staging serta CMS/API kedua environment
memakai `b4bd932646d9`, seluruh layanan ber-healthcheck sehat. Image migration
aktif juga tersedia. Snapshot ini bukan kondisi pasca-cleanup.

Rilis staging `3ecbab49352e892e8e0dfc3b2badb2b384e1ac78` gagal saat export image
migration. Runner juga gagal menulis `_diag/Worker_20261201-030337-utc.log`
dengan `No space left on device`. Root filesystem 98 GB mencapai 100% dengan
ruang tersedia 0; inode baru terpakai 44%. PostgreSQL staging restart berulang
dan API staging unhealthy, sementara container production tetap healthy.

Operator memegang lock deployment lalu membersihkan hanya unused build cache
dengan `docker builder prune --all --force`. Docker melaporkan cache 51,76 GB
dibersihkan; sesudahnya root filesystem terpakai 54 GB (58%) dengan ruang
tersedia 40 GB. Cache menjadi 0, sedangkan 119 image rilis dan dua volume tetap
ada. Semua container ber-healthcheck kembali healthy, termasuk PostgreSQL/API
staging; Named Tunnel tetap running. Tidak dilakukan reset database atau
penghapusan volume.

Snapshot setelah pemulihan masih memakai web production `3b9485899fdb`, web
staging `088027046569`, dan CMS/API kedua environment `088027046569`. Rilis baru
`3ecbab4` belum dianggap berhasil hanya karena ruang disk sudah pulih; jalankan
workflow staging pada head terbaru dan periksa hasil CMS/API serta web.

Pencegahan berikutnya sudah disiapkan pada payload build di repository dan
**belum diverifikasi aktif di VM**: cache cleanup dengan target unused cache
10 GB sebelum/sesudah build, serta syarat 20 GiB dan 500.000 inode tersedia
sebelum setiap build image. Detail batas dan aktivasi melalui PR ada di
[kebijakan kapasitas build](release-flow.md#kapasitas-build-dan-cache).

### PR lanjutan: retensi artifact dan monitoring storage

Patch cache/preflight di atas mengendalikan unused build cache dan menolak build
saat kapasitas kurang. Patch tersebut tidak membatasi seluruh pemakaian disk:
image rilis, worktree, log, backup, dan data database tetap bisa bertambah.
Pemeriksaan sebelum build juga bukan reservasi ruang sepanjang build berjalan.

**Pembaruan 3 Desember:** tahap pertama sudah dipasang, diperiksa setelah cleanup
manual, dan diaktifkan di VM. Maintenance setelah deploy staging serta timer
harian pertama sudah terverifikasi sukses. Notifikasi eksternal dan retensi backup/log/bundle tidak termasuk tahap
pertama.
Tujuannya menjaga pertumbuhan storage tanpa menghilangkan kandidat promosi,
kemampuan rollback, atau data aplikasi.

- [x] Tetapkan kebijakan retensi: minimal dua versi sebelumnya, kandidat berumur
  minimal 24 jam, dan ambang 20 GiB serta 500.000 inode bebas.
- [x] Buat inventaris artifact yang dilindungi: image container running maupun
  stopped, kandidat rilis yang sedang diproses, artifact CMS/API/migration untuk
  promosi staging, serta image/source yang diperlukan manifest rollback yang
  masih disimpan. Status Docker `reclaimable` saja bukan dasar penghapusan.
- [x] Sediakan dry-run yang menampilkan daftar dan alasan kandidat cleanup.
  Penghapusan dibatasi pada image/project ETH yang dikelola deployment; volume
  database, backup, gateway/tunnel, dan resource lain tidak ikut dibersihkan.
- [x] Bersihkan worktree managed yang sudah melewati retensi melalui Git,
  setelah memastikan tidak aktif, tidak memiliki perubahan lokal, dan tidak
  dibutuhkan rollback. Pertahankan checkout `/opt/eth-web`, konfigurasi Caddy
  aktif, serta worktree pengguna yang tidak terkait.
- [x] Serialisasi maintenance dengan lock deployment dan hindari cleanup saat
  build/deploy aktif. Kegagalan cleanup harus tercatat dan tidak dianggap sukses.
- [x] Periksa ruang kosong dan inode pada filesystem runner, Docker, dan release;
  jadwalkan pemeriksaan harian dan catat hasil di log.
- [x] Periksa hasil maintenance otomatis setelah deploy dan timer harian pertama.
- [ ] Tentukan tujuan notifikasi eksternal agar penurunan kapasitas terlihat
  sebelum build berikutnya.

Kriteria penerimaan PR: dry-run dan cleanup terbukti melindungi artifact aktif,
promosi, dan rollback; pemeriksaan health CMS/API/web tetap lulus; pengulangan
cleanup aman; serta pengujian disk/inode rendah dan kegagalan cleanup lulus pada
lingkungan terisolasi. Catat perubahan kapasitas dari hasil VM saat penerimaan,
tanpa menganggap disk tidak mungkin penuh kembali setelah fitur ini tersedia.

## Riwayat integrasi artikel — 30 November 2026

Output operator mengonfirmasi web production `4c78e83903cc`, web staging
`6dac0ca92e51`, serta API/CMS kedua environment `6dac0ca92e51` healthy.
Helper promosi CMS production yang baru telah dipasang dengan checksum cocok
dan berhasil mempromosikan artifact staging. Tabel baseline di bawah mendahului
rilis integrasi artikel ini.

Health gateway ke keempat hostname merespons 200, tetapi `/artikel` dan
`/api/article-homepage` pada kedua container web merespons 502 dengan
`Article API unavailable`. Web tidak memiliki `NUXT_API_BASE_URL` dan hanya
terhubung ke gateway. Default `localhost:3001` menunjuk container web sendiri.

Compose web di repository kini menetapkan `NUXT_API_BASE_URL=http://api:3001`
dan menyambungkan web ke network API environment yang sesuai:
`eth-cms-production_egress` atau `eth-cms-staging_egress`. Network tersebut sudah
dimiliki project CMS dan hanya berisi API sebelum web ditambahkan. Web tetap
berada di network gateway; database tetap di network internal CMS. Tidak ada
port baru yang dipublikasikan atau API yang ditambahkan ke network gateway.

Operator telah memasang Compose staging dari `b035bca` dan melakukan recreate
dengan image existing. Pada 08:13 UTC, `/api/article-homepage` dan `/artikel`
melalui gateway staging merespons **200**. Backup:
`/etc/eth-web/staging/web.compose.yaml.before-articles-20261130T081320Z-4133700`.
Pada checkpoint ini output command pemulihan manual production belum diberikan.
Status berikutnya sudah diperbarui melalui konfirmasi keberhasilan rilis terpadu
ke staging dan production pada bagian status terbaru di atas.
Pertahankan secret Ducking dan origin production. Jangan memakai `compose down`.
Pemulihan ini memakai alur legacy dengan pemasangan Compose manual. Alur terpadu
baru di bawah menggantikannya: setiap kandidat staging memiliki artifact CMS,
dan Compose disinkronkan oleh launcher sebelum helper melakukan self-check.

## Pemeriksaan deployment dan promosi berikutnya

Helper web di repository sekarang memeriksa keberadaan network API sebelum
deploy, URL API runtime, koneksi ke network API yang tepat, dan tidak adanya
koneksi ke network API environment lain. `/api/article-homepage` serta `/artikel`
wajib merespons tepat HTTP 200 langsung dari container target. HTTPS publik
diperiksa terpisah untuk membuktikan route tunnel.
Container healthy dengan artikel 502 atau redirect tidak dianggap deploy sukses;
setelah swap gagal, helper menjalankan rollback aplikasi existing.

Helper production membandingkan hash konfigurasi Compose sebelum melewati deploy
image yang sama, termasuk perubahan environment/network. Drift runtime juga
memaksa recreate. Jalur "already deployed" tetap memeriksa endpoint artikel.
Payload helper dijalankan dari bundle root-owned yang mengikuti SHA rilis.

Urutan rilis kandidat dari `dev`:

Bootstrap telah selesai; [prosedur bootstrap](release-flow.md#bootstrap-satu-kali-oleh-operator)
disimpan sebagai referensi provisioning VM baru atau maintenance launcher.

1. Pengguna review dan merge PR `dev` → `staging`. Workflow **Release staging to
   VM** membangun CMS/API, kemudian web, pada SHA yang sama. Launcher otomatis
   memvalidasi dan menyinkronkan payload/Compose dari SHA tersebut.
2. Setelah workflow dan penerimaan staging lulus, pengguna review dan merge PR
   `staging` → `main`. Workflow **Release production to VM** mempromosikan
   artifact CMS/API teruji, kemudian merilis web pada SHA pemicu production.
3. Verifikasi HTTPS publik, login/editor CMS, scroll/fullscreen toolbar, dan
   artikel. Promosi source tidak menyalin akun atau konten database.

Workflow per environment berbagi antrean VM dan tidak lagi menggunakan filter
path yang dapat melewatkan artifact CMS untuk source tree terbaru. Tidak ada
job web terpisah yang berjalan mendahului CMS. Pengujian launcher dan helper ada
di [runbook verifikasi](release-flow.md#verifikasi-lokal), menggunakan sandbox
Linux tanpa network atau Docker socket host.

## Baseline layanan sebelum integrasi artikel

| Layanan | Branch rilis | Image aktif | Kondisi |
| --- | --- | --- | --- |
| Web production: `ethcargoindo.com`, `www` | `main` | `eth-web-web:642a60067b1f` | Healthy; canonical memakai `https://ethcargoindo.com`. `www` redirect ke apex. |
| Web staging: `staging.ethcargoindo.com` | `staging` | `eth-web-staging:cf98975b8b30` | Healthy; canonical memakai domain staging; header `noindex, nofollow`. |
| CMS/API production: `cms.ethcargoindo.com` | `main` | API/CMS `642a60067b1f` | CMS, API, dan PostgreSQL healthy; readiness API/database lulus. |
| CMS/API staging: `cms-staging.ethcargoindo.com` | `staging` | API/CMS `642a60067b1f` | CMS, API, dan PostgreSQL healthy; readiness API/database lulus. |

Snapshot SHA runtime sebelum integrasi artikel, bukan rilis terakhir:
web production dan CMS/API kedua environment:
`642a60067b1f02569a1f9f784e81b202acea4f07`. SHA runtime web staging:
`cf98975b8b3082be2caf6a175d624b6dedf7794d`.

SHA branch tidak selalu sama dengan SHA image aktif. Commit dokumentasi atau
sinkronisasi repository tidak berarti aplikasi di VM sudah dirilis ulang.
Env, domain, database, session secret, dan prefix Spaces staging/production
memang terpisah meskipun source code aplikasinya sama.

## Pengembangan dan persetujuan rilis

Pekerjaan fitur dan perbaikan rutin dilakukan langsung di `dev`. Branch baru
hanya dibuat bila ada kebutuhan isolasi yang jelas atau permintaan pengguna.
Push ke `dev` menyimpan pekerjaan tanpa merilis staging maupun production.

Promosi mengikuti `dev` → `staging` → `main`. Buat PR dari `dev` ke `staging`,
lalu PR dari `staging` ke `main` setelah perubahan staging disetujui dan diuji.
Pengguna melakukan review, approval, dan merge melalui GitHub. Agent tidak
push langsung atau merge sendiri ke `staging` maupun `main`.

Kesamaan kode diperiksa melalui diff seluruh source tree. Nomor commit dapat
berbeda akibat merge PR walaupun isi filenya identik. Selama fitur dikerjakan,
`dev` boleh lebih maju; kesamaan dipulihkan melalui promosi PR yang disetujui.
Branch `prod` dan branch tugas lama bukan jalur kerja atau rilis aktif.

| Workflow | Pemicu | Helper VM |
| --- | --- | --- |
| [Release staging](../.github/workflows/deploy-web-staging.yml) | Setiap push `staging`, atau manual | Launcher CMS staging, lalu launcher web staging. |
| [Release production](../.github/workflows/deploy-web.yml) | Setiap push `main`, atau manual | Launcher CMS production, lalu launcher web production. |

Merge PR memperbarui branch tujuan dan memicu workflow tersebut. Kedua workflow
berbagi antrean `eth-vm-release`. Promosi CMS/API
memerlukan artifact exact SHA yang telah diuji dan masih aktif di staging.

Helper CMS/API di repository memetakan commit `main` ke exact SHA image API yang
sedang healthy di staging. SHA artifact wajib ada dalam riwayat `staging` dan
`main`, serta seluruh source tree artifact harus identik dengan source tree
`main`. Ketiga image tetap memakai SHA/tag staging; production tidak build ulang.
Manifest menyimpan `sourceSha` production, `artifactSourceSha` staging, dan
`sourceTree`. Rilis web membangun image dari source branch tujuannya.

**Riwayat aktivasi perbaikan merge PR, sebelum migrasi launcher.** Helper production
memiliki checksum `cea846ae…`, owner/mode `root:root 755`, dan CMS/API production
saat itu memakai artifact staging `6dac0ca92e51`. Helper lama mewajibkan commit
`main` sendiri ada di riwayat staging, sehingga merge PR gagal meskipun tree
identik. Re-run tidak mengganti helper root-owned. Riwayat prosedur pemasangan
ada di [runbook aktivasi](cms-production.md#aktivasi-perbaikan-promosi-merge-pr).

Untuk sinkronisasi repository tanpa perubahan aplikasi dan tanpa rilis VM,
marker `[skip ci]` pada pesan commit merge melewati workflow push. Pengecualian
ini harus dijelaskan di PR; rilis fitur normal tetap menjalankan workflow.
Sinkronisasi branch tidak memerlukan perubahan konfigurasi production.

## Routing dan identitas Docker

Request publik melewati Named Tunnel langsung ke service URL per hostname:
web production `web:3000`, web staging `web-staging:3000`, CMS
`cms-production:3000` / `cms-staging:3000`, dan CRM
`crm-production:3000` / `crm-staging:3000`.
API CMS memakai PostgreSQL pada network internal project masing-masing;
`api.ethcargoindo.com` tetap digunakan layanan lain.

| Web | Project Compose | Service | Container | Alias pada `eth-web_default` |
| --- | --- | --- | --- | --- |
| Production | `eth-web` | `web` | `eth-web-web-1` | `eth-web-web-1`, `web` |
| Staging | `eth-web-staging` | `staging-web` | `eth-web-staging-staging-web-1` | `eth-web-staging-staging-web-1`, `staging-web`, `web-staging` |

Service staging harus tetap bernama `staging-web`. Nama lama `web` pernah
menyebabkan Docker DNS membagikan upstream production dengan staging.
Container lama sudah dihapus; staging sekarang terhubung ke `eth-web_default`
tanpa alias `web`. Helper memeriksa alias runtime serta menolak container legacy,
termasuk yang stopped. Rollback image memakai service baru pada Compose baru.

## File dan konfigurasi VM

| Sumber repository | Lokasi atau fungsi VM |
| --- | --- |
| `deploy/release-launcher.sh` | Empat entry point sudo existing; launcher stabil `root:root 0755`. |
| `deploy/deploy-web.sh`, `deploy/web.compose.yaml` | Payload production di bundle exact SHA; Compose `/etc/eth-web/web.compose.yaml`. |
| `deploy/deploy-web-staging.sh` | Payload staging di `/var/lib/eth-release/web-staging/<sha>/helper.sh`, `root:root 0755`. |
| `deploy/web-staging.compose.yaml` | `/etc/eth-web/staging/web.compose.yaml`, `root:root 0644`. |
| `deploy/github-runner-web-staging.sudoers` | `/etc/sudoers.d/github-runner-deploy-eth-web-staging`, `root:root 0440`. |
| `deploy/deploy-cms-*.sh`, `deploy/cms.compose.yaml` | Payload CMS/API di bundle exact SHA dan Compose per environment. |
| `deploy/named-tunnel.compose.yaml` | Cloudflare Named Tunnel project `eth-web-named-tunnel`. |
| `deploy/tests/` | Pengujian helper deployment dan backup. |

Sesudah bootstrap, launcher mengambil payload helper dan Compose dari exact SHA
pemicu, memvalidasinya, menyimpan bundle root-owned, lalu menyinkronkan Compose
sebelum deployment. Self-check source tetap aktif pada payload. Launcher sendiri,
env/secret, tunnel, dan sudoers merupakan maintenance infrastruktur yang
terpisah dari allowlist sinkronisasi rutin.

Caddy tidak lagi dipakai. Arsip konfigurasi lama dan status cleanup checkout VM
tercatat pada [cutover](direct-tunnel-cutover-plan.md). Jangan reset/pull checkout
VM atau mengubah worktree lain sebagai bagian maintenance.
Env CMS berada di `/etc/eth-cms/staging/` dan `/etc/eth-cms/production/`.
Jangan mencetak secret. Operasi VM dilakukan satu command per giliran dengan
pemeriksaan output sebelum tindakan berikutnya; akses SSH langsung tidak diasumsikan.

## Riwayat hasil verifikasi sebelum migrasi launcher

Pemulihan web staging dirilis pada `cf98975…` melalui
[workflow 46351350470](https://github.com/ETH-APPS/eth-web/actions/runs/46351350470),
berstatus `completed/success`. Helper dan Compose terpasang cocok dengan source,
owner/mode benar, serta validasi Bash dan Compose lulus. Dua belas skenario
helper sandbox dan uji Compose lokal terisolasi juga lulus.

| Pemeriksaan 30 November 2026 | Hasil |
| --- | --- |
| Health web staging dan production | HTTPS 200, JSON `status=ok`; `www` redirect ke apex. |
| Home dan artikel `airwaybill-adalah` | HTTPS 200 di kedua environment; judul artikel ada di HTML server. |
| Canonical Home dan artikel | Origin production `https://ethcargoindo.com`; origin staging `https://staging.ethcargoindo.com`. |
| Sitemap | 26 URL per environment, seluruhnya memakai origin masing-masing, termasuk artikel yang diuji. |
| Header staging | Health, Home, artikel, sitemap membawa `X-Robots-Tag: noindex, nofollow`; web production tidak membawa `noindex`. |
| Health CMS kedua environment | HTTPS 200 dengan `status=ok` dan `noindex, nofollow`. |
| Readiness API kedua environment | `/health` pada port internal 3001 merespons 200/`data.status=ok`, termasuk `SELECT 1` ke database. |
| Resource lain saat pemulihan staging | ID web production, gateway, tunnel, CMS/API/PostgreSQL kedua environment tetap sama. Semuanya healthy; tunnel running tanpa healthcheck. |

## Batas kondisi saat ini

Artikel web sudah memakai API dan rilis terpadu staging/production telah
dikonfirmasi berhasil oleh operator. Snapshot runtime dan penerimaan fungsional
rinci tetap dicatat berdasarkan bukti masing-masing, bukan disimpulkan seluruhnya
dari keberhasilan pipeline.
Staging dipublikasikan sementara dengan `noindex` atas persetujuan operator;
Cloudflare Access belum aktif. `noindex` tidak membatasi akses pengunjung.

Akun penulis production dengan `CMS_ACCESS` sudah diprovisi. Penerimaan browser,
sesi, serta upload/create/read konten production belum lengkap di luar penerimaan
cutover ini. Routing aktif dicatat pada runbook tunnel langsung.

Backup sebelum cutover `20261130T021623Z-before-main-cutover.dump` berhasil
di-restore ke PostgreSQL 17 terpisah. Backup/manifest rilis CMS production tersimpan
di `/var/backups/eth-cms/production/` dan
`/var/lib/eth-cms-deploy/production/manifests/`. Salinan di luar VM, jadwal,
dan retensi backup belum disiapkan.
