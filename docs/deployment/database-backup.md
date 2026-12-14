# Backup PostgreSQL lokal setiap jam

**Panduan ini merekam paket per jam yang terpasang**, bukan installer terbaru.
Untuk source kandidat enam-jam terenkripsi, path, aktivasi dan rollback baru,
gunakan [runbook backup offsite](database-backup-offsite.md). Kandidat belum
dipasang; jangan ikuti prosedur instalasi historis untuk SHA kandidat.

**Kebutuhan lanjutan, 14 Desember:** pengguna memilih backup setiap 6 jam,
retensi 7 hari, bucket `cargoindo` yang sama dan enkripsi sebelum upload.
[Keputusan dan batas verifikasi](database-backup-plan.md#keputusan-terbaru--14-desember-2026).
Ini belum mengubah source atau VM; runbook berikut menjelaskan paket lokal
per jam yang sudah dipasang. Uploader/enkripsi belum tersedia.

**Persiapan 15:45 WIB:** age 1.4.0 dan recipient root-owned tersedia di VM;
identity Mac/salinan terenkripsi dan uji dummy lintas mesin lolos. Itu belum
integrasi enkripsi pada job. Revisi berikutnya ada di
[handoff kode backup off-VM](database-backup-offsite-handoff.md), tanpa tindakan
VM/bucket pada tugas implementasi lokal.

**Bukti otomatis 14 Desember, 14:36:31 WIB:** timer active/waiting; journal
menunjukkan job sukses local-only pukul 11:00, 12:00, 13:00 dan 14:00 WIB.
Backup terbaru yang dilaporkan 249318 byte, pemicu berikutnya 15:00 WIB.
Service Result=success, ExecMainStatus=0 dan inactive/dead setelah oneshot
selesai adalah kondisi normal. Empat artifact otomatis belum diperiksa ulang
checksum/permission secara independen atau diuji restore. Bukti rinci ada di
[catatan operasional](../audit/README.md).

**Pembaruan 14 Desember 2026, sekitar 10:30 WIB:** operator sudah memasang paket
dari `ca986495…`, memverifikasi backup manual (248799 byte, checksum cocok),
dan mengaktifkan timer pada 10:19:30 WIB. Timer active/waiting dengan pemicu
pertama 11:00 WIB; pada checkpoint 10:30 keberhasilan otomatis belum dibuktikan,
kemudian dikonfirmasi lewat journal sebagaimana pembaruan di atas. Bukti di
[catatan operasional](../audit/README.md). Bagian prosedur pemasangan di
bawah menjelaskan langkah penerimaan, bukan status bahwa paket masih belum
terpasang. Restore production, off-VM dan notifikasi belum tersedia/terverifikasi.

Pengguna meminta backup lokal dahulu tanpa upload. Pengelola dilaporkan
mengizinkan bucket `cargoindo` yang sama; pembuktian akses privat tetap terbuka. Desain
off-VM/enkripsi tetap di [rancangan backup](database-backup-plan.md).

## Apa yang disiapkan

```text
systemd timer setiap jam
  → lock backup + deployment → cek ruang → PostgreSQL production yang aktif
  → pg_dump custom ke folder sementara privat
  → cek header + pg_restore --list + SHA-256 → terbitkan satu folder backup
  → simpan metadata sukses → rotasi backup terjadwal → status/journal
```

Ini seperti memfotokopi lemari arsip setiap jam, kemudian menyimpan beberapa
salinan di lemari terkunci **dalam VM yang sama**. Jika VM/storage hilang,
salinan lokal juga bisa hilang. Paket ini belum menyediakan perlindungan
bencana off-VM. Dump tidak mencakup gambar Spaces, role global PostgreSQL,
secret, atau konfigurasi seluruh VM.

| File repository | Target VM / fungsi |
| --- | --- |
| [database-backup.py](../../deploy/ops/backup/backup.py) | `/usr/local/lib/eth-release/database-backup.py`; job production-only, tanpa argumen |
| [database-backup-policy.json](../../deploy/ops/backup/policy.json) | `/etc/eth-release/database-backup-policy.json`; batas lokal, root 600 |
| [eth-postgres-backup.service](../../deploy/systemd/eth-postgres-backup.service) | `/etc/systemd/system/eth-postgres-backup.service`; menjalankan job sebagai root |
| [eth-postgres-backup.timer](../../deploy/systemd/eth-postgres-backup.timer) | `/etc/systemd/system/eth-postgres-backup.timer`; jadwal, enabled oleh operator pada 14 Desember |
| [install-database-backup.sh](../../deploy/install/backup.sh) | Installer operator dari SHA yang direview; tidak menjadi entry sudoers runner |
| [test_database_backup.py](../../deploy/tests/test_database_backup.py) | Fixture lokal, kegagalan/retensi, serta integrasi PostgreSQL dan installer opsional |

Source launcher dan tool maintenance diperbarui untuk antrean. Tidak ada
perubahan workflow dari patch antrean, helper rilis, Compose, env aplikasi,
database atau layanan VM. Tidak ada uploader, SDK storage, credential bucket,
atau pemanggilan API/provider dalam job.

## Jadwal, tujuan dan retensi

- Production saja, Compose project `eth-cms-production`, service `postgres`,
  database tetap `eth_apps_production`. Staging tidak disentuh. Container
  ditemukan lewat label; harus tunggal, running/healthy dan memakai image
  `postgres:17-bookworm`. Client `pg_dump` harus versi 17 dan env database di
  container harus cocok. Perubahan identitas runtime memerlukan review.
  Client Docker dipatok ke socket lokal `/var/run/docker.sock`, bukan context
  atau `DOCKER_HOST` dari environment pemanggil.
- Jadwal setiap jam pada menit `00` WIB, dengan toleransi timer satu menit.
  `Persistent=true` memicu satu catch-up ketika timer aktif kembali setelah
  melewatkan jadwal; bukan membuat satu dump untuk setiap jam yang terlewat.
  Hanya bentrok lock deployment yang dicoba ulang dalam run yang sama, sekitar
  5 dan 10 menit setelah percobaan awal. Kegagalan lain menunggu jadwal berikutnya.
- Output hanya `/var/backups/eth-cms/production/scheduled/`. Folder root 700,
  file root 600. Tiap titik menjadi `hourly-<UTC>-<id>/database.dump` dan
  `backup.json`. Ada `status.json` pada directory scheduled.
- Template menyimpan **24 titik sukses terakhir**, bukan aturan umur tepat
  24 jam. Nilai ini usulan default paket untuk direview sebelum aktivasi.
  Saat job gagal, cakupan waktunya dapat lebih panjang dan titik terbaru
  dapat lebih tua. Menghapus semua versi lama setiap jam tidak diterapkan.
- Cek awal membutuhkan minimal **20 GiB + batas dump 1 GiB** tersedia dan
  500.000 inode. Saat streaming, cek ulang cadangan 20 GiB. Batas dump 1 GiB
  dapat dinaikkan lewat policy yang direview (maksimum paket 4 GiB).
  Ini pemeriksaan headroom, bukan reservasi kapasitas terhadap proses lain.
- Retensi hanya setelah dump baru selesai, header dan archive list lolos,
  checksum dihitung, serta folder/metadata diterbitkan. Backup pradeploy di
  parent directory, referensi manifest rilis, media dan file lain tidak
  dihapus. Partial milik job yang tertinggal boleh dibersihkan setelah
  backup baru sukses; symlink/struktur asing membuat rotasi gagal tertutup.
- Dump lokal **belum dienkripsi**, sama dengan pola dump pradeploy existing;
  akses filesystem dibatasi root. Enkripsi dan penyimpanan kunci pemulihan
  menjadi paket off-VM berikutnya. Jangan mengunggah dump ini secara manual
  lewat uploader gambar yang menetapkan `public-read`.

Metadata memuat waktu mulai dump dan selesai, container/image ID, ukuran serta
SHA-256; tanpa password, connection string atau isi record. `pg_restore --list`
memeriksa daftar archive, bukan membuktikan seluruh data berhasil direstore.
Checksum membuktikan identitas byte file, bukan kebenaran isi bisnis.

## Lock dan dampak operasional

Job mengambil `eth-postgres-backup.lock`, lalu mencoba `eth-release-deploy.lock`
dan `eth-cms-production-deploy.lock` secara nonblocking, dalam urutan itu.
Jika salah satu dari dua lock deployment sibuk, job mencatat `deferred`,
melepas lock deployment yang sempat didapat, lalu menunggu 300 detik. Ada
**dua retry** dalam proses yang sama: sekitar menit ke-5 dan ke-10 dari
percobaan awal. Jika percobaan ketiga masih bentrok, job keluar dengan status
`failed`, alasan `DEPLOY_LOCK_RETRIES_EXHAUSTED` dan exit 1; tidak ada retry
lain sebelum pemicu per jam berikutnya. Dump, validasi, kapasitas dan
konfigurasi yang gagal tidak memicu retry.

Lock khusus backup tetap dipegang selama jeda. Proses kedua yang menemukannya
sibuk keluar dengan `LOCK_BUSY` tanpa menyentuh status. Timer per jam tetap
memicu service `oneshot` yang sama, tanpa timer retry, proses baru, atau
`Restart=`. Pemicu terhadap unit yang masih berjalan tidak mengantre satu
backup tambahan; jadwal berikutnya tetap mengikuti jam kalender. Batas start
service 19 menit mencakup 10 menit jeda dan anggaran backup 9 menit existing.
Retry tidak disimpan lintas reboot; timer `Persistent=true` tetap mengikuti
perilaku catch-up kalender, bukan memutar ulang tiap percobaan.

Setelah [keenam launcher diperbarui](release-flow.md#pembaruan-enam-launcher-oleh-operator),
deployment (termasuk staging) menunggu global lock hingga 600 detik; launcher
lama tetap dapat langsung gagal. Setelah [tool storage diperbarui](storage-lifecycle.md#otomatis-dan-cara-membaca-hasilnya),
maintenance juga menunggu lock maksimal 600 detik, termasuk jika backup mulai
di sela rilis dan maintenance. Jika maintenance yang lebih dahulu mendapat lock,
backup mengikuti retry di atas. Timeout atau kegagalan maintenance tidak
membatalkan rilis aplikasi yang sudah berhasil. Installer backup tidak
berjalan saat mutex backup sibuk, termasuk selama jeda retry; installer launcher
memakai global lock dan lock helper, sehingga dapat berjalan ketika backup
sedang jeda tetapi tidak saat dump. Operasikan installer dalam jendela terpisah.

`pg_dump` membaca database online dengan opsi read-only dan lock-wait timeout
15 detik; tidak memerlukan penghentian aplikasi. Proses tetap memakai CPU/I/O
PostgreSQL dan dapat berbenturan dengan DDL di luar helper yang bekerja sama.
Nice/IO priority service hanya mengatur client host, bukan server/proses
di container. Ukur dampaknya pada penerimaan VM dan evaluasi saat data besar.

Dump memiliki timeout 300 detik **di dalam container**, ditambah batas client
host dan service. Jika output melebihi batas/ruang kurang, client berhenti
menulis file tetapi menguras stream sampai proses dump selesai/timeout, lalu
gagal. Saat host client/service dipaksa mati atau Docker bermasalah, proses
exec di container dapat bertahan sampai timeout internal; lock host saja
tidak membuktikan semua proses remote sudah selesai pada kondisi abnormal.
Periksa proses backup sebelum mencoba maintenance darurat, tanpa membuka
isi data. Jangan menghapus lock file untuk mengatasi lock yang sibuk.

Job memakai user OS `postgres` dan `POSTGRES_USER` existing pada container,
melalui Unix socket lokal tanpa mencetak/menyalin credential host. Role
backup khusus dengan hak lebih kecil belum diprovisi pada tahap ini.

## Pemasangan dan aktivasi adalah langkah berikutnya

**Prosedur penerimaan:** pemasangan dan aktivasi sudah dilakukan pada VM
existing sesuai pembaruan di atas; jangan mengulang sebagai bagian audit ini.
Untuk pemasangan berikutnya, review diff, batas retensi/disk, hasil
tes, potensi bentrok lock dan pilih source SHA yang benar-benar memuat paket.
File yang masih untracked tidak tersedia melalui `git show <SHA>:<path>`.
Penyiapan ini tidak membuat commit/push untuk mendapatkan SHA tersebut.

1. Operator mengambil installer dari exact reviewed SHA yang tersedia di
   repository VM sebagai file sementara root-owned, memeriksa checksum dan
   sintaksnya; tidak `pull/reset` checkout atau menggunakan script tak dikenal.
2. Installer dijalankan operator sebagai root dengan reviewed SHA 40 karakter.
   Installer mengambil empat file paket dari commit tersebut sebagai `ethapps`,
   memeriksa path/owner/policy dan lock, lalu memasangnya. Policy existing
   dipertahankan. Timer/service yang aktif atau timer enabled ditolak.
3. Installer menjalankan `systemd-analyze verify` dan `daemon-reload`, tetapi
   **tidak start/enable timer/service**, membuat dump, mengubah sudoers,
   menjalankan deployment atau mengunggah objek. Kegagalan instalasi dapat
   meninggalkan sebagian file paket; jangan lanjut aktivasi sebelum selesai
   dan checksum/owner seluruh file cocok. Ia bukan installer transaksional.
4. Pada sesi operasional berikutnya, lakukan satu backup manual lewat service
   setelah scope penulisan lokal disetujui. Periksa hasil metadata, checksum,
   izin, status dan ruang. Jangan tampilkan dump, archive list atau data.
5. Setelah penerimaan pertama, operator mengaktifkan timer. Verifikasi daftar
   timer, eksekusi terjadwal pertama, umur backup terakhir dan ukuran/retensi.
   Catch-up dapat berjalan segera setelah timer diaktifkan.

Pemasangan infrastruktur ini terpisah dari merge rilis aplikasi dan tidak
otomatis terjadi ketika workflow GitHub berhasil.

## Status dan kegagalan

`status.json` membedakan `deferred`, `success`, `failed` dan tahap
`backup-complete-retention-pending`. `deferred` bukan sukses: `last_success`
sebelumnya dipertahankan selama menunggu dan jika batas retry tercapai.
Kegagalan sebelum backup baru terbit tidak mengubah `last_success` atau
memutar retensi. Jika backup baru terbit tetapi rotasi gagal, titik baru
tercatat dan service tetap gagal. Kebijakan/path tidak valid atau penghentian
paksa bisa gagal tanpa memperbarui status; lihat status service/journal,
terutama jika `deferred` tertinggal padahal unit sudah berhenti.

Job tidak meneruskan stdout/stderr mentah tool ke log. Diagnostic `pg_dump`
termasuk warning menyebabkan job gagal, tanpa menampilkan isinya. Untuk
investigasi, gunakan operator berwenang dalam scope terpisah; jangan menyalin
raw error yang mungkin berisi metadata sensitif ke chat.

Pemeriksaan read-only setelah pemasangan/aktivasi kelak:

```bash
systemctl list-timers eth-postgres-backup.timer --all --no-pager --full
systemctl show eth-postgres-backup.service --no-pager \
  -p Result -p ExecMainStatus -p ExecMainStartTimestamp -p ExecMainExitTimestamp
sudo journalctl -u eth-postgres-backup.service --since '24 hours ago' --no-pager -o cat
sudo stat -c '%U:%G | %a | %n' /var/backups/eth-cms/production/scheduled/status.json
```

Journal dari **job ini** hanya berisi ID/ukuran/reason code; jangan memakai
perintah dump log semua layanan untuk pemeriksaan backup. Belum ada notifikasi
eksternal atau pemantauan ketika VM mati. Umur `dump_started_at_utc` dari
metadata dan kegagalan job perlu dipantau; contoh ambang awal >2 jam perlu
disepakati bersama tujuan notifikasinya. Frekuensi satu jam bukan jaminan RPO.

Untuk menghentikan jadwal pada tahap operasional kelak, disable/stop **timer**
saja, lalu tunggu service aktif selesai. Tindakan tersebut tidak menghapus dump
atau mematikan PostgreSQL. Tidak ada cleanup backup dalam installer/uninstaller.

## Pengujian dan batas bukti

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -p 'test_database_backup.py' -v
bash -n deploy/install/backup.sh
# Opsional: perlu Docker lokal dan image existing, hanya fixture terisolasi.
PYTHONDONTWRITEBYTECODE=1 RUN_POSTGRES_BACKUP_INTEGRATION=1 \
  python3 deploy/tests/test_database_backup.py PostgresIntegration -v
PYTHONDONTWRITEBYTECODE=1 RUN_BACKUP_INSTALL_INTEGRATION=1 \
  python3 deploy/tests/test_database_backup.py InstallerIntegration -v
```

Unit tests memeriksa kegagalan dump/TOC, capacity, batas ukuran, warning,
discovery container, lock, retry/status, izin/symlink/hardlink, metadata, checksum serta
retensi termasuk jam VM mundur. Integrasi PostgreSQL memakai container 17
tanpa jaringan/port/volume project, hanya tabel fixture, lalu restore ke
database fixture terpisah. Container dihapus sesudah tes.

Sandbox installer adalah Linux sekali pakai, source read-only, tanpa network
atau Docker socket. `systemctl`, `systemd-analyze` dan fetch source diganti
stub: membuktikan kontrak installer dan batas file, **bukan** keberhasilan
unit systemd/aktivasi pada Ubuntu VM. Bukti systemd nyata dan eksekusi job
di VM dicatat terpisah pada pembaruan operasional di atas. Restore backup
production belum diuji.

Referensi: [PostgreSQL 17 pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html),
[systemd.timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html).
