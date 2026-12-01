# Alur rilis terpadu dan launcher VM

## Status dan tujuan

**Status 1 Desember 2026: launcher sudah dipasang dan alur rilis sudah dipakai.**
Operator mengonfirmasi promosi `dev` → `staging` → `main` pada malam 30 November
berhasil tanpa masalah. Metadata source PR #9 dan #10 tercatat di
[ringkasan deployment](README.md#status-rilis-terbaru--1-desember-2026).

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
   Compose dari bundle. Env, Caddy, tunnel, dan sudoers tidak termasuk allowlist.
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

## Verifikasi lokal

```bash
bash -n deploy/release-launcher.sh deploy/install-release-launcher.sh
bash deploy/tests/test-release-launcher.sh
bash deploy/tests/test-web-staging.sh
bash deploy/tests/test-web-production.sh
bash deploy/tests/test-cms-production.sh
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
