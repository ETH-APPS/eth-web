# Alur rilis terpadu dan launcher VM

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

## Bootstrap satu kali oleh operator

**Sudah selesai pada VM existing.** Prosedur berikut disimpan untuk provisioning
VM baru atau migrasi infrastruktur, bukan langkah yang diulang pada setiap PR.
Pada migrasi pertama, lakukan sebelum merge kandidat yang memperkenalkan
workflow baru. Tidak ada deployment aplikasi pada langkah bootstrap.

1. Pastikan run deployment selesai. Fetch `dev` menggunakan deploy key existing
   tanpa pull/reset checkout `/opt/eth-web`; catat exact SHA yang sudah ditinjau.
2. Ambil `deploy/install-release-launcher.sh` dari SHA itu ke file sementara
   root-owned dan cocokkan SHA-256 dengan yang diberikan pada rilis. Jalankan
   `bash -n`, lalu `bash <file-sementara> <exact-SHA>` sebagai root.
3. Installer memegang global lock dan keempat lock legacy, mem-backup seluruh
   entry point, memeriksa launcher source, dan memasang keempat entry point
   sebagai `root:root 0755`. Jika pemasangan gagal di tengah, entry point lama
   dikembalikan. Backup ada di `/var/lib/eth-release/bootstrap-backups/`.
4. Periksa checksum/owner/mode keempat entry point dan output installer. Sudoers
   existing tetap dipakai karena path serta kontrak no-argument tidak berubah.
5. Merge PR `dev` → `staging`; gunakan workflow baru pada head tersebut.
   **Jangan re-run run lama sebelum migrasi**, karena source lama tidak memiliki
   protocol payload v1. Setelah staging diterima, lanjutkan PR ke `main`.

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
bash -n deploy/release-launcher.sh deploy/install-release-launcher.sh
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
mencakup empat entry point, dua rilis berurutan dengan payload/Compose berubah,
rerun, salah SHA/head, protocol lama, source/sintaks/config tidak valid, symlink,
bundle berubah, lock, payload gagal, dan rollback bootstrap. Regression helper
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
