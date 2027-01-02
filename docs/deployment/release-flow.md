# Alur rilis terpadu dan launcher VM

[Paket pemulihan konfigurasi](configuration-recovery-plan.md) menentukan
snapshot sesuai runtime, pemulihan image+konfigurasi per komponen, aturan
credential dan tes lokal. **Status 19 Desember 2026:** flag global recovery
aktif; jalur sukses staging dan production `5dbfcc7…` diterima dengan paket
`accepted` CMS/API, web dan CRM. Checker metadata production memvalidasi
checksum dan tidak menemukan journal swap tertinggal. [Laporan penutupan](../audit/closure-2026-12-19.md)
memuat bukti dan backlog. Rilis sukses ini bukan pengujian rollback live.

Jika kandidat gagal sesudah swap dan pemulihan lolos, exit rilis tetap nonzero
dan marker komponen gagal tidak maju. Build/preflight gagal sebelum swap
mempertahankan aplikasi lama. Hanya komponen gagal yang dipulihkan; database
dan branch Git tidak dikembalikan otomatis. Kesalahan fitur yang tidak terdeteksi
healthcheck/probe tidak otomatis memicu rollback. Lihat
[kontrak operator](configuration-recovery-plan.md#perilaku-otomatis-dan-tindak-lanjut-operator)
untuk membedakan gagal rilis, gagal pemulihan dan gagal maintenance.

Untuk nama runtime lama/baru, pemulihan snapshot, dan pemisahan maintenance
PostgreSQL/tunnel dari rilis aplikasi, lihat [rencana transisi nama container](container-names.md).

## Bootstrap v2 dan pemulihan

Kandidat reviewed `4ededa34e6bf44a024ebc15a47e5f418f7e7bb3d` tersedia di GitHub
dan repository VM. Operator memasang launcher/sudoers pada 14 Desember 2026
13:52:20 WIB. Snapshot:
`/var/lib/eth-release/bootstrap-backups/20261214T065220Z-vlAHbn3P`.
Delapan launcher dan sudoers cocok dengan checksum/owner/mode source. Pada
14:02:45 WIB seluruh sudoers parsed OK dan izin runner sesuai; pada 14:05:43
WIB service runner aktif kembali (MainPID=2410261, active/running, enabled).
Bootstrap launcher diterima. PR #86 kemudian merged ke staging pada
14:15:09 WIB menjadi `c78baaea8e6a387da5083fecf93d77fd6b49db22`; workflow
49233629280 completed/success, termasuk release stack dan maintenance.
Pemeriksaan operator berikutnya: empat image staging berlabel SHA merge,
aplikasi/database healthy dan mount volume sesuai baseline 14:27 WIB,
network/port sesuai target 14:28 WIB, 16 migration staging selesai dan cocok
dengan source 14:30 WIB. Pada 14:31:50 WIB tujuh checksum bundle cocok dengan
source reviewed, empat marker sukses menunjuk SHA rilis, dan Compose CMS
staging v1 dipertahankan untuk transisi. Pemeriksaan dasar mekanisme staging
diterima; uji fitur menyeluruh dan promosi main terpisah. Metadata mount bukan
pembuktian isi/kelengkapan data.
Lihat [bukti operator](../audit/README.md). Prosedur berikut tetap sebagai
runbook; jangan mengulang instalasi hanya karena langkahnya tercantum.

1. Setelah review, ambil exact SHA kandidat ke repo VM sebagai `ethapps`, tanpa
   `pull/reset`. Ekstrak `deploy/install/release.sh` dengan `git show` ke lokasi
   privat root; cocokkan checksum dengan source yang direview dan cek sintaks.
2. Dalam sesi terpisah yang disetujui, jeda pemicu/runner dan tunggu semua run
   aktif serta launcher yang mengantre selesai. Inventaris enam launcher dan
   sudoers lama, path `/etc` aplikasi, marker CRM root-owned `0644`, versi Docker
   Compose dan identitas container/volume. Jangan mengubah timer backup untuk
   pemasangan launcher; jika lock sibuk jangan paksa atau hapus lock.
3. Operator menjalankan `bash "$installer" "$reviewed_sha"` sebagai root.
   Installer mengambil launcher dan sudoers dari SHA itu, memvalidasi sudoers,
   menahan lock rilis lama dan baru, lalu menyimpan `Pre-update snapshot` di
   `/var/lib/eth-release/bootstrap-backups/`. Snapshot mencatat checksum dan
   target yang sebelumnya tidak ada. Installer tidak menjalankan rilis,
   provisioning CRM, sinkronisasi Compose, atau perubahan timer.
4. Cocokkan delapan checksum/mode launcher `root:root 0755` serta
   `/etc/sudoers.d/github-runner-deploy-eth-stack` `root:root 0440`. Periksa
   `visudo -c` dan izin no-arg efektif runner tanpa menjalankan entry rilis.
   Pastikan maintenance existing tersedia dan CRM siap; jangan membuat marker
   sebagai jalan pintas. Setelah review terpisah, baru lanjut PR ke staging;
   terima hasil staging sebelum PR ke `main`.
5. Jika penggantian gagal, installer mencoba pemulihan tiap target. Jika hasil
   tidak cocok atau proses terputus, tetap jeda runner; periksa snapshot dan
   jalankan `bash "$installer" --restore "$snapshot_id"` dengan installer
   reviewed yang sama. `absent` pada manifest berarti hapus target baru dari
   pemasangan tersebut; installer memverifikasi manifest sebelum memulihkan.
   Periksa kembali checksum, mode, dan sudoers efektif. Snapshot v2 bukan format
   snapshot installer historis di bawah.
6. Jika branch rilis sudah memakai workflow v2, **jangan pulihkan launcher v1
   sambil workflow v2 masih bisa dipicu**. Pertahankan launcher kompatibel untuk
   rollback source/workflow lewat PR dan head branch yang benar. Rollback source
   tetap tunduk pada guard promosi tree/history. Pemulihan instalasi tidak
   memulihkan aplikasi dan bukan restore database; periksa komponen yang sudah
   berubah sebelum menetapkan tindak lanjut.

| Source v2 | Tujuan runtime di VM |
| --- | --- |
| `deploy/release/launcher.sh` | `/usr/local/sbin/deploy-eth-{staging,production}` dan enam entry legacy di bawah |
| `deploy/sudoers/github-runner-stack.sudoers` | `/etc/sudoers.d/github-runner-deploy-eth-stack`; izin dua path tetap, no-arg |
| `deploy/release/{protocol,deploy-stack.sh,lib/*.sh}` + `deploy/compose/apps.compose.yaml` | `/var/lib/eth-release/stack-<env>/v2-<sha>/` sebagai `protocol`, `helper.sh`, `common.sh`, `cms.sh`, `web.sh`, `crm.sh`, `compose.yaml`, dan `SHA256SUMS` |
| Template aplikasi | Disalin ke `/etc/eth-cms/production/cms.compose.yaml`, `/etc/eth-web/{staging/,}web.compose.yaml`, dan `/etc/eth-crm/<env>/crm.compose.yaml` sesuai target; CMS staging v2 memakai template dari bundle langsung |
| `deploy/compose/tunnel.compose.yaml` | Source terpisah untuk project `eth-web-named-tunnel`; tidak dipasang launcher |
| `deploy/ops/backup`, `deploy/ops/storage`, `deploy/systemd` | Lokasi job/policy/unit existing, lihat runbook masing-masing; tidak dipasang oleh bootstrap v2 |

Launcher memeriksa head setelah global lock (maks. 600 detik), memilih manifest
path tetap dari SHA itu, dan menolak bundle berubah, dependency hilang, symlink
atau protokol tidak dikenal. Enam entry legacy menerima v1 dari path historis
di commit tersebut, bukan `HEAD`; bila diberi source v2, tetap hanya menjalankan
komponen yang ditentukan path. Dua entry stack hanya menerima v2. File
`/etc/eth-cms/staging/cms.compose.yaml` dijaga tetap berformat v1 selama transisi
karena validator production v1 membacanya tanpa profil. CMS staging v2 memakai
project dan volume yang sama, tetapi menjalankan Compose dari bundle v2. Guard
tree/history production tetap berlaku saat kedua branch berbeda versi.

Workflow v2 menjalankan CMS/API → web → CRM, lalu maintenance sebagai langkah
terpisah setelah lock stack lepas. CRM wajib: marker yang tidak aman/hilang
gagal sebelum swap. Kandidat login CRM juga memerlukan env privat dan jaringan
API scope yang benar pada preflight seluruh stack. Transisi placeholder
memerlukan [review dan approval CRM khusus](crm.md#operator-sebelum-staging).
API/migration/CMS dan CRM production mempromosikan image
staging; web production memakai SHA `main`. Prebackup production harus lolos
sebelum migration. Komponen berhasil menulis marker sendiri; stack menulis
marker hanya jika seluruh komponen berhasil. Jika web gagal setelah CMS sehat,
CMS tidak dikembalikan, CRM tidak berjalan, dan rollback hanya terhadap web.
Backup terjadwal tetap bisa defer/retry selama stack memegang lock.

Timeout job tetap 120 menit staging dan 90 menit production: sampai dua kali
10 menit untuk antrean stack dan maintenance, bukan empat seperti v1. Ukur
durasi build, backup, migration dan maintenance pada penerimaan; tidak ada
jaminan durasi atau rollback stack atomik dari fixture.

## Checklist migration sebelum rilis

**Aturan review disepakati 17 Desember 2026; belum merupakan gate otomatis.**
Berlaku untuk perubahan schema, backfill, serta perubahan bentuk/nilai data
yang dapat ditulis meskipun tidak ada DDL baru. Pedoman teknis ada di
[backend guidelines](../backend-guidelines.md#database-migrations-and-rollback-compatibility).
Isi bukti pada PR/review rilis, bukan mencentang berdasarkan keberadaan file.

- [ ] Catat SHA kandidat serta artifact/source SHA production sebelumnya yang
  benar-benar berjalan sebagai target rollback. Periksa kembali sebelum
  promosi jika production sudah berubah sejak tes.
- [ ] Tinjau SQL/schema dan penulisan data aplikasi: kolom/constraint baru,
  rename/drop, null, enum/JSON, backfill, default, lock dan durasi. Migration
  yang sudah diterapkan tidak diedit atau dihapus.
- [ ] Pastikan aplikasi sebelumnya dapat membaca dan menulis pada DB hasil
  migration, termasuk setelah kandidat menulis data baru. Catat endpoint/
  skenario serta bukti tes; health/SELECT 1 bukan pengujian kecocokan ini.
- [ ] Jika perlu beberapa rilis, tulis urutan kesiapan pembaca/penulis, kapan
  fitur penulisan baru boleh aktif, dan kapan struktur lama boleh dihapus.
  Jika belum cocok/terverifikasi, jangan mengandalkan rollback image; pecah
  rollout atau sepakati rencana maintenance/pemulihan secara eksplisit.
- [ ] Uji dengan PostgreSQL disposable dan data sintetis: siapkan schema/data
  versi sebelumnya, terapkan migration kandidat, uji kandidat, lalu aplikasi
  sebelumnya dengan client-nya sendiri pada DB yang sama tanpa restore.
  Tidak memakai DB operasional, dump production atau provider nyata.
- [ ] Catat backup pramigration dan rencana pemulihan terpisah, termasuk
  penanganan data yang masuk setelah backup. Jangan otomatis restore database
  hanya karena deployment aplikasi gagal. Catat juga batas rollback konfigurasi
  dan stack; kecocokan database saja tidak memulihkan seluruh deployment.

CI API sekarang membuktikan tes kandidat pada DB baru yang dimigration.
Skenario versi lama → migration → kandidat → versi lama di atas **belum
diimplementasikan otomatis**. Checklist ini menetapkan bukti yang dituju;
hasil belum tersedia harus dinyatakan belum terverifikasi. Penambahan checklist
tidak mengotorisasi migration, restore, deploy atau perubahan workflow.

## Riwayat launcher v1

**Status 14 Desember 2026:** enam launcher versi antrean dari source
`ca986495…` sudah dipasang operator, checksum sama dan root:root 755;
runner kembali active/running. Tool/unit maintenance juga diperbarui terpisah.
Ini bukti pemasangan, belum bukti antrean lewat deployment nyata. Rencana
penataan ulang source/launcher/helper ada di
[kontrak penyederhanaan](../deployment-restructure-plan.md). Bagian di bawah
merekam kontrak dan pemasangan v1, bukan instruksi pemasangan v2.

**Pembaruan routing 6 Desember 2026:** helper web/CRM memeriksa container
langsung; CMS dan lifecycle storage tidak mensyaratkan gateway. Rilis staging
`a3a06f7d89c673405259152a6d60dcfd1a822977` dan production
`d063b1d0884d380e01fea8972ed1cfe2e555757b` sukses sebelum Caddy dihentikan.
Tool storage terpasang diperbarui terpisah dari payload launcher. HTTPS publik
setelah rilis tetap wajib; lihat [catatan cutover](direct-tunnel-cutover-plan.md).

## Status dan tujuan

**Status 1 Desember 2026: launcher sudah dipasang dan alur rilis sudah dipakai.**
Operator mengonfirmasi promosi `dev` → `staging` → `main` pada malam 30 November
berhasil tanpa masalah. Metadata source PR #9 dan #10 tercatat di
[arsip deployment](history.md#riwayat-rilis-launcher--1-desember-2026).

Output bootstrap pada 30 November 2026 pukul 14:13 UTC membuktikan:

- Source installer: `02bcd51244e422510e8a844bc02a41314367f84e`; checksum installer
  cocok sebelum dijalankan.
- Keempat entry point memiliki checksum
  `5cd3ff27de25af144861694906901c1b2035d6079da7fe1e164a8238b5d1a14e`
  dan owner/mode `root:root 755`.
- Backup entry point lama:
  `/var/lib/eth-release/bootstrap-backups/20261130T141321Z-158257`.
- Bootstrap sendiri tidak menjalankan deployment aplikasi; keberhasilan rilis
  berikutnya dikonfirmasi terpisah oleh operator pada 1 Desember.

Alur lama memerlukan pemasangan manual setiap helper/Compose berubah. Alur baru
memisahkan launcher root yang stabil dari payload deployment yang mengikuti
source rilis. Perubahan rutin payload dan Compose tidak memerlukan pemasangan
manual di VM lagi setelah migrasi ini.

## Jalur normal setelah bootstrap

1. Pengguna review dan merge PR `dev` → `staging`.
2. Workflow **Release staging to VM** menjalankan CMS/API dahulu, lalu web.
   Kedua langkah menerima exact `GITHUB_SHA` yang sama.
3. Pengguna menerima hasil pengujian staging, lalu review dan merge PR
   `staging` → `main`.
4. Workflow **Release production to VM** mempromosikan artifact CMS/API staging,
   lalu merilis web dari exact SHA merge production.

**Pembaruan CRM 4 Desember:** staging dan production sudah dapat diakses melalui
HTTPS. Workflow menjalankan CRM sesudah web, sebelum maintenance, bila marker
`/etc/eth-crm/<environment>/ready` tersedia. Staging membangun CRM; production
memakai artifact staging. Identitas image production terhadap staging masih
memerlukan verifikasi dari output VM. Alur provisioning, domain, rollback, dan
penerimaan ada di [deployment CRM](crm.md). Empat launcher CMS/web existing tetap
dipakai; installer CRM telah memasang dua entry baru terpisah.

Kedua workflow berbagi antrean `eth-vm-release`, tidak membatalkan run aktif,
dan memproses setiap push branch rilis. Filter path dihapus agar commit web-only
atau docs-only tetap memiliki kandidat CMS staging dengan source tree lengkap
yang cocok. Docker build cache tetap dipakai. Workflow CMS terpisah dihapus;
web tidak dijalankan jika langkah CMS/API gagal.

SHA merge `main` boleh berbeda dari SHA artifact CMS staging. Helper production
tetap memeriksa kesamaan seluruh source tree dan memakai ulang image staging
tanpa rebuild. Staging harus tetap menjalankan kandidat yang diterima saat
production dipromosikan. Tidak ada merge atau push otomatis ke branch rilis.

## Apa yang dilakukan launcher

Satu source `deploy/release-launcher.sh` dipasang sebagai empat entry point
yang sudah diizinkan sudoers:

| Entry point | Branch tetap | Payload | Compose root-owned |
| --- | --- | --- | --- |
| `/usr/local/sbin/deploy-eth-cms-staging` | `staging` | `deploy/deploy-cms-staging.sh` | `/etc/eth-cms/staging/cms.compose.yaml` |
| `/usr/local/sbin/deploy-eth-web-staging` | `staging` | `deploy/deploy-web-staging.sh` | `/etc/eth-web/staging/web.compose.yaml` |
| `/usr/local/sbin/deploy-eth-cms-production` | `main` | `deploy/deploy-cms-production.sh` | `/etc/eth-cms/production/cms.compose.yaml` |
| `/usr/local/sbin/deploy-eth-web` | `main` | `deploy/deploy-web.sh` | `/etc/eth-web/web.compose.yaml` |

Source launcher juga mendukung dua entry CRM berikut. Keduanya telah dipasang
di VM; `install-crm-deploy.sh` digunakan untuk provisioning VM baru, bukan
bootstrap ulang keempat entry CMS/web.

| Entry point CRM | Branch tetap | Payload | Compose root-owned |
| --- | --- | --- | --- |
| `/usr/local/sbin/deploy-eth-crm-staging` | `staging` | `deploy/deploy-crm.sh` | `/etc/eth-crm/staging/crm.compose.yaml` |
| `/usr/local/sbin/deploy-eth-crm-production` | `main` | `deploy/deploy-crm.sh` | `/etc/eth-crm/production/crm.compose.yaml` |

Launcher tidak menerima argumen; stdin wajib tepat satu SHA 40 karakter.
Nama entry point menentukan target, sehingga caller tidak memasok branch,
destination path, atau shell command bebas. Launcher:

1. Mengambil global lock `/run/lock/eth-release-deploy.lock` sampai payload selesai.
   Versi antrean mencatat lock didapat; jika sibuk, mencatat bahwa launcher
   menunggu maksimal 600 detik. Jika timeout, exit 1 sebelum fetch/payload.
2. Fetch branch tetap lewat deploy key read-only SSH 443 sebagai `ethapps`,
   kemudian memastikan head branch sama dengan SHA pemicu. Run lama yang
   tertinggal ditolak; dispatch workflow pada head terbaru.
3. Membaca hanya dua path source yang diizinkan: helper dan Compose untuk target
   itu. Source disimpan sebagai bundle root-owned di
   `/var/lib/eth-release/<app>-<environment>/<sha>/`.
4. Memeriksa marker protocol v1, sintaks Bash, dan resolved Compose dengan env
   root-owned tanpa mencetak nilai secret. Bundle existing harus identik dengan
   source pinned; symlink dan bundle yang berubah ditolak.
5. Backup Compose existing jika berbeda dan menggantinya secara atomik dengan
   Compose dari bundle. Env, tunnel, dan sudoers tidak termasuk allowlist.
6. Menjalankan helper bundle sebagai root dengan SHA yang sama. Helper tetap
   memegang lock aplikasi, membandingkan source, memeriksa artifact/health,
   melakukan backup/migration CMS, dan rollback aplikasi sesuai perilaku existing.
7. Menulis `last-successful-sha` hanya setelah helper berhasil.

Payload yang melakukan self-check menggunakan lokasi script aktual
`BASH_SOURCE[0]`, sehingga file launcher yang stabil tidak dibandingkan dengan
payload yang memang berbeda. Pemeriksaan kesamaan source tetap dipertahankan.

Kode helper pada branch rilis sekarang merupakan kode privileged yang dijalankan
root. Review perubahan `deploy/` dan workflow sebelum merge; pertahankan akses
write/approval branch rilis pada pengelola yang dipercaya. Launcher hanya
mengambil source dari branch rilis tetap, bukan branch PR atau path pilihan runner.

## Pembaruan enam launcher oleh operator

**Diterapkan operator 14 Desember 2026.** Snapshot audit 12 Desember 2026
mencocokkan empat launcher CMS/web dengan `02bcd512…` dan dua CRM dengan
`f5d9dc72…`; ukur ulang checksum, owner, dan mode keenam path di atas sebelum
operasi. Installer lama hanya memperbarui empat path; installer CRM adalah
provisioning dan bukan jalur pembaruan ini. Installer revisi ini mensyaratkan
keenam entry point sudah ada; tidak mengubah sudoers, Compose, marker CRM,
storage policy, atau jadwal backup.

1. Sepakati jendela maintenance. Jeda pemicu rilis/runner dan tunggu run aktif
   **serta launcher yang sudah menunggu** selesai; jangan jalankan helper manual.
   Pastikan backup/maintenance storage tidak sedang berjalan atau akan mulai
   saat operasi. Global lock mencegah bagian terlindungi berjalan bersamaan,
   tetapi launcher yang sudah dibuka sebelum penggantian dapat tetap memakai
   versi lama. Jika installer melaporkan lock sibuk, tunggu lalu ulangi instalasi;
   jangan menghapus lock file.
2. Catat full reviewed SHA yang benar-benar memuat installer dan launcher ini.
   Ambil commit ke repository VM dengan deploy key existing sebagai `ethapps`,
   tanpa `pull/reset` checkout. Ekstrak installer dengan `git show` dari SHA itu
   ke file sementara di direktori privat root; cocokkan SHA-256 installer dan
   catat checksum launcher yang diharapkan dari review. Jalankan `bash -n` pada
   installer, lalu `bash "$installer" "$reviewed_sha"` sebagai root. Gunakan
   SHA yang benar-benar sudah memuat patch; diff lokal belum menjadi source
   yang dapat diambil melalui git show. Pemasangan existing memakai ca986495…;
   jangan mengulang prosedur ini hanya karena sedang membaca panduan.
3. Installer mengambil launcher dari SHA tersebut sebagai `ethapps`, memegang
   global lock lalu lock helper dalam urutan maintenance storage, dan mencetak
   `Pre-update snapshot:` sebelum penggantian pertama. Simpan ID snapshot dari
   `/var/lib/eth-release/bootstrap-backups/`. Keenam file diganti dengan rename
   atomik per file, bukan satu transaksi filesystem. Periksa enam SHA-256 dan
   `root:root 755`; semuanya harus cocok dengan launcher reviewed. Verifikasi
   sudoers/readiness existing tanpa menjalankan launcher.
4. Jika gagal, installer mencoba mengembalikan keenam salinan lama. Jika
   pemulihan gagal, proses terputus paksa, atau hasil verifikasi tidak cocok,
   jangan lanjutkan rilis. Tetap jeda runner. Verifikasi isi snapshot dengan
   `sha256sum -c SHA256SUMS` dari folder snapshot, kemudian jalankan installer
   reviewed yang sama sebagai root: `bash "$installer" --restore "$snapshot_id"`.
   Mode restore memakai lock yang sama dan mengembalikan byte masing-masing
   target (termasuk versi CRM yang berbeda). Periksa kembali semua checksum
   dan izin sebelum membuka antrean. Jika path hilang/tidak aman atau snapshot
   rusak, installer menolak; perlu pemulihan operator sebelum runner dibuka.
5. Setelah pemeriksaan, buka kembali antrean. Deployment penerimaan adalah
   tindakan terpisah, dari head branch saat itu. Merge aplikasi **tidak** memasang
   launcher VM, dan update launcher **tidak** memasang atau mengaktifkan backup.

Antrean tidak menjamin FIFO. Head selalu diambil setelah lock didapat; SHA
yang sudah tersalip ditolak. Tidak ada retry launcher setelah helper berjalan.
Timeout job workflow existing (120 menit staging / 90 production) tidak diubah:
tambahan waktu tunggu lock hingga empat kali 10 menit per run (CMS/web/CRM
dan maintenance storage), menyisakan 80/50 menit untuk pekerjaan lainnya.
Itu anggaran, bukan jaminan untuk build yang lambat; ukur job dan waktu tunggu
saat penerimaan VM. Tool maintenance perlu diperbarui terpisah; lihat
[antrean storage](storage-lifecycle.md#otomatis-dan-cara-membaca-hasilnya).

Setelah bootstrap, perubahan rutin `deploy/deploy-*.sh` dan Compose mengikuti
rilis secara otomatis. Perubahan launcher/protocol itu sendiri atau provisioning
env/secret tetap merupakan maintenance infrastruktur; source launcher tidak
boleh menimpa dirinya sendiri dari payload.

## Kegagalan dan penerimaan

Validasi source/Bash/Compose yang gagal berhenti sebelum sinkronisasi atau swap
aplikasi. Jika payload gagal, workflow tetap gagal; helper menangani rollback
aplikasinya. Compose yang sudah tervalidasi serta backup-nya dipertahankan untuk
audit/pemulihan. Tidak ada transaksi rollback gabungan CMS+web atau pembatalan
migration database otomatis. Jika web gagal setelah CMS sukses, CMS tetap pada
hasil langkahnya dan rilis belum diterima sepenuhnya.

Web wajib memiliki URL API yang benar, koneksi hanya ke network API environment
tujuan, serta HTTP 200 pada `/api/article-homepage` dan `/artikel`. Verifikasi
HTTPS publik, login/editor CMS, dan acceptance UI tetap dilakukan setelah
workflow sukses. Bootstrap tidak menyalin akun atau konten antar-database.

## Kapasitas build dan cache

**Status patch pencegahan 1 Desember 2026:** implementasi berada di payload
repository; aktivasi VM menunggu promosi patch melalui PR dan hasil rilisnya.
Launcher existing otomatis mengambil payload versi baru, sehingga perubahan ini
tidak memerlukan bootstrap launcher lagi. Cleanup manual yang sudah memulihkan
disk VM dicatat di [arsip insiden](history.md#insiden-disk-penuh-dan-pemulihan--1-desember-2026).

Payload CMS staging, web staging, dan web production menjalankan kebijakan yang
sama sebelum setiap build image yang benar-benar diperlukan. Payload CRM staging
yang baru disiapkan juga mengikuti kebijakan ini:

1. Bersihkan unused build cache dengan target 10 GB. CLI Buildx modern memakai
   `--max-used-space 10GB --min-free-space 25GB --reserved-space 0`; CLI legacy
   memakai `--keep-storage 10GB`. Tidak ada fallback ke cleanup tanpa batas bila
   CLI tidak mendukung kebijakan tersebut; build dihentikan dengan pesan jelas.
2. Periksa filesystem runner `/opt/actions-runner`, Docker data directory, dan
   worktree kandidat. Masing-masing harus memiliki minimal 20 GiB serta 500.000
   inode tersedia sesudah cleanup. Kegagalan membaca kapasitas juga menghentikan
   build. Artifact rilis existing yang direuse tidak memerlukan build baru.
3. Jalankan build, lalu bersihkan cache dengan kebijakan yang sama pada hasil
   sukses maupun gagal. Exit code build gagal dipertahankan. Jika build berhasil
   tetapi cleanup sesudahnya gagal, deployment dihentikan sebelum application swap.

Cleanup ini memakai `docker builder prune`, bukan image/container/volume prune.
Image aplikasi, artifact migration, backup, dan volume database dipertahankan.
Target cache berlaku pada record yang bisa direklamasi; layer yang masih
direferensikan image atau build aktif tetap dilindungi Docker.

Retensi image rilis dan worktree lama terpisah dari batas build cache. Pada
2 Desember 2026, operator menyelesaikan cleanup manual dan dry-run ulang, lalu
memverifikasi `enabled=true` serta timer aktif menunggu jadwal 03.15 WIB. Pada
3 Desember, journal membuktikan timer menjalankan mode APPLY sekitar tiga detik
dan selesai sukses, tanpa kandidat cleanup; ruang tersedia saat run 45,46 GiB.
Lihat [hasil timer harian](storage-lifecycle.md#hasil-timer-harian--3-desember-2026).
Cleanup otomatis setelah rilis
staging sudah terverifikasi dari log PR #24: mode APPLY selesai dalam 14 detik.
Lihat
[bukti penerimaan VM](storage-lifecycle.md#status-vm--2-desember-2026).

Jika footprint image
atau data lain membuat ruang tetap di bawah batas sesudah cleanup cache, build
berhenti sebelum dimulai. Operator perlu mengkurasi artifact berdasarkan image
aktif serta kebutuhan rollback/promosi atau menambah storage. Jangan menyimpulkan
bahwa seluruh image bertanda reclaimable boleh dihapus: image migration staging
tetap diperlukan untuk promosi walaupun tidak memiliki container running.
Preflight ini memberi headroom, bukan reservasi kapasitas terhadap proses lain.

## Verifikasi lokal

```bash
find deploy/release deploy/install -name '*.sh' -exec bash -n {} \;
bash deploy/tests/test-release-launcher.sh
bash deploy/tests/test-web-staging.sh
bash deploy/tests/test-web-production.sh
bash deploy/tests/test-build-storage.sh
bash deploy/tests/test-crm.sh
bash deploy/tests/test-crm-install.sh
bash deploy/tests/test-cms-production.sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p 'test_storage_lifecycle.py' -v
git diff --check
```

Sandbox menggunakan Linux tanpa network dan tanpa Docker socket host. Pengujian
mencakup enam entry point, dua rilis berurutan dengan payload/Compose berubah,
rerun, salah SHA/head, protocol lama, source/sintaks/config tidak valid, symlink,
bundle berubah, lock lepas/timeout, SHA tersalip saat menunggu, exit code payload,
update enam launcher, rollback setelah penggantian parsial, dan restore snapshot.
Regression helper
memeriksa eksekusi dari bundle root-owned dan SHA production yang tertinggal.
Verifikasi implementasi pada 30 November mencakup 93 skenario sandbox dan satu
uji backup/restore PostgreSQL 17 terpisah, seluruhnya lulus. Bukti bootstrap VM
dan konfirmasi rilis operator dicatat terpisah pada bagian status di atas;
pengujian lokal tidak menggantikan penerimaan fungsional aplikasi.

Patch storage diuji terpisah dengan skenario disk/inode rendah pada runner,
Docker directory, dan checkout, cache yang berhasil dibersihkan, CLI modern/
legacy, kapasitas yang tidak dapat dibaca, serta cleanup/build gagal. Regression
helper memeriksa bahwa kegagalan kapasitas tidak menjalankan build atau mengganti
container. Kebijakan sengaja self-contained pada tiga payload root-owned;
pengujian memastikan implementasinya identik dan build tidak melewati wrapper.
