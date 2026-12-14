# Rancangan backup database per jam

**Rancangan awal 13 Desember; status diperbarui 14 Desember 2026.**
Disusun dari hasil inventaris read-only VM pada 13 Desember 2026.
Pengguna memilih backup per jam; rincian retensi, kunci pemulihan dan notifikasi
di bawah merupakan usulan yang perlu diselesaikan dalam paket implementasi.
Saat menyusun rancangan awal tidak membuat dump, mengunggah objek, menjalankan
restore atau mengubah VM. Pengujian fixture lokal pada tahap berikutnya
dicatat terpisah di bawah dan pada runbook lokal; bukan operasi production.

## Tahap lokal yang disiapkan — 14 Desember

Pengguna meminta menyiapkan backup lokal per jam sambil menunggu konfirmasi
pengelola bucket. [Paket dan runbook lokal](database-backup.md) sudah disiapkan
di repository: job, policy template, service/timer, installer tanpa aktivasi
dan tes fixture. **Pembaruan operasional sekitar 10:30 WIB:** operator sudah
memasang source `ca986495…`, membuat satu backup production manual dan
memverifikasi checksum/izin. Policy aktual keep_last=24; timer enabled sejak
10:19:30 WIB, tetapi pemicu otomatis pertama 11:00 WIB belum dibuktikan.
Lihat [bukti bertahap](../audit/README.md). Tes dengan data dummy dan
archive list bukan bukti restore backup production.

Antrean lokal kini disiapkan: launcher menunggu global lock hingga 600 detik;
backup yang bentrok mencoba lagi setelah sekitar 5 dan 10 menit, tanpa
menjalankan proses lain atau menandai sukses palsu. Lihat [perilaku lock dan
status](database-backup.md#lock-dan-dampak-operasional) serta [pembaruan enam
launcher](release-flow.md#pembaruan-enam-launcher-oleh-operator). Pemasangan dan
penerimaan systemd di VM tetap tahap tersendiri.

**Bucket tertunda:** output pengguna pada 14 Desember 2026 pukul 08:46:24 WIB
menunjukkan `HeadBucket=200`, `GetBucketAcl=403 AccessDenied` dan
`GetBucketPolicy=403 AccessDenied` untuk `cargoindo`, endpoint
`sgp1.digitaloceanspaces.com`. Itu tidak membuktikan kemampuan upload privat
atau bahwa objek akan tertutup dari akses publik. Menunggu konfirmasi
pengelola dan, pada tahap terpisah, pembuktian memakai objek dummy. Tidak ada
upload database/objek uji atau perubahan bucket saat pemeriksaan ini.

Desain enkripsi/off-VM di bawah adalah tahap lanjutan; belum diimplementasikan
dalam paket lokal dan bukan prasyarat yang diasumsikan sudah tersedia.

## Tujuan dan cakupan awal

- Production lebih dahulu, database `eth_apps_production`. Pengguna menyatakan
  pemakaian sekarang konten, tarif dan kurs estimasi, belum transaksi uang/impor
  nyata. Kebutuhan pemulihan dievaluasi ulang sebelum transaksi nyata aktif.
- Target titik pemulihan sekitar satu jam ketika jadwal dan upload berhasil;
  bukan jaminan bila job gagal, VM mati atau koneksi/storage bermasalah.
- Jadwal melalui systemd timer di VM, independen dari merge/GitHub Actions.
  Backup sebelum migration production yang sudah ada tetap dipertahankan.
- Dump PostgreSQL format custom, memakai client yang sesuai versi server.
  Gunakan backup logis, bukan menyalin volume PostgreSQL yang sedang aktif.
- Database dump tidak mencakup file gambar Spaces atau seluruh secret/config
  VM. Pemulihan role/config dan akses secret perlu runbook terpisah; opsi dump
  existing --no-owner/--no-privileges memerlukan penyiapan owner/izin tujuan.

## Alur yang diusulkan

```text
Timer per jam → lock & cek kapasitas → pg_dump ke file sementara privat
  → cek exit/format/checksum → enkripsi → upload objek privat unik
  → verifikasi objek → catat sukses → rotasi sesuai kebijakan
```

1. Cegah backup bertumpuk dengan lock dan koordinasikan dengan deployment/
   migration production. Tetapkan timeout/retry yang jelas; jangan menganggap
   skip karena lock sama dengan backup sukses. Jangan menahan rilis tanpa batas.
2. Buat dump ke .partial, directory root 700 dan file root 600. Periksa exit
   code, ukuran nonzero dan daftar archive; baru tandai hasil dump lengkap.
   pg_restore --list bukan bukti restore seluruh data berhasil.
3. Enkripsi dengan tool standar teruji sebelum upload. Rancangan public-key
   memungkinkan VM menyimpan kunci enkripsi publik; kunci pemulihan privat
   dikelola pihak berwenang di luar VM dan harus tersedia saat disaster.
   Jangan hanya menyimpan kunci pemulihan bersama VM yang hendak dilindungi.
4. Upload file terenkripsi memakai nama timestamp/ID unik. Hindari menimpa
   satu objek latest sebagai satu-satunya salinan. Jangan memakai uploader
   gambar aplikasi yang menetapkan ACL public-read.
5. Verifikasi ukuran/integritas dari readback objek terenkripsi dengan SHA-256
   atau mekanisme checksum end-to-end yang terbukti didukung. Metadata checksum
   yang dikirim sendiri atau ETag tidak otomatis membuktikan SHA-256 isi objek.
   Catat status/durasi/ukuran/checksum/object key dan waktu backup, tanpa token,
   password, connection string atau isi data.
6. Rotasi hanya pada path/prefix yang dikelola job ini, setelah titik baru
   berhasil diverifikasi pada penyimpanan terkait. Kegagalan tidak menghapus
   salinan terakhir yang berhasil. Batasi kapasitas spool/retry dan periksa
   free space agar upload gagal berkepanjangan tidak memenuhi disk VM.

## Penyimpanan dan usulan retensi

| Bagian | Rancangan |
| --- | --- |
| Lokal | Subdirectory terpisah, misalnya /var/backups/eth-cms/production/scheduled/; usulan simpan 24 titik per jam terakhir |
| Off-VM | Bucket/prefix khusus backup, misalnya backups/postgres/production/, dengan objek privat dan terenkripsi |
| Retensi off-VM | Usulan hingga 24 titik per jam + 7 harian + 4 mingguan; satu titik dapat memenuhi lebih dari satu kategori |
| Backup lama/pradeploy | Jangan dihapus otomatis oleh pemasangan job baru; pertahankan referensi manifest rilis dan pisahkan kebijakan retensinya |
| Secret | Config sensitif root 600 di luar Git; key backup khusus dengan hak minimum bila tersedia |
| Status | Metadata sukses lokal yang terlindungi; keberhasilan lokal dan remote dibedakan |
| Kegagalan | Job exit gagal, status tercatat, notifikasi ke tujuan yang ditentukan; pemantauan umur backup remote diperlukan juga saat VM mati |

Angka retensi adalah usulan awal, bukan nilai yang sudah disetujui/terpasang.
Jangan menerjemahkan permintaan tidak menumpuk menjadi menghapus seluruh titik
pemulihan lama setiap jam. Rotasi tidak boleh menyasar media, backup pradeploy
existing atau objek di luar prefix allowlist. Batas spool/minimum disk perlu
disesuaikan ukuran dump dan ruang yang diperlukan build/deployment.

## Gate privasi bucket sebelum data nyata diunggah

Bucket media yang sama boleh dievaluasi jika policy dan key benar-benar
mendukung objek backup privat. Prefix backups/ hanya pengelompokan nama,
bukan pembatas keamanan. Permission objek, bucket policy, akses anonim origin/
CDN dan kemampuan list/read/write/delete key perlu dinilai; kemampuan upload
gambar tidak membuktikan kemampuan backup privat.

Mulai dengan metadata/policy read-only bila akses memungkinkan. Jika perlu
probe tulis, gunakan objek dummy nonsensitif pada scope terpisah setelah paket
tersebut direview; belum dilakukan sekarang. AccessDenied pada pembacaan policy
bukan bukti policy privat. Jika bukti tidak cukup atau policy membuat backup
terbuka, gunakan bucket/akses backup yang disediakan pengelola berwenang.
Enkripsi tidak dipakai sebagai alasan sengaja mempublikasikan objek backup.

## Paket implementasi dan bukti penerimaan

Siapkan di repository: script backup, policy template tanpa secret, service/
timer, installer yang terkontrol, status kegagalan, tes dan runbook pemulihan.
Timer belum di-enable dan script belum dipanggil workflow saat baru ditambahkan.
Jangan mengubah kontrak launcher/payload rilis untuk menyisipkan dependensi
root yang tidak ikut dipatok SHA tanpa review desain tersendiri.

Verifikasi awal menggunakan data dummy/fixture, bukan layanan/data production:

- Dump/restore PostgreSQL 17 pada container/database uji terisolasi; gunakan
  [test yang sudah ada](../../deploy/tests/test-postgres-backup.sh) sebagai referensi.
  Keberadaan script tersebut bukan bukti telah dijalankan pada VM/backup nyata.
- Tes kegagalan dump/enkripsi/upload/readback, lock, ruang kurang, .partial,
  metadata status serta retensi yang tidak keluar dari allowlist.
- Tes bahwa media, backup pradeploy dan salinan terakhir tidak terhapus; tidak
  ada credential/data muncul pada log/error. Gunakan fake storage atau objek
  dummy untuk tes provider, tanpa kuota RMB atau koneksi aplikasi production.
- Buktikan private access dan verifikasi encrypted artifact sebelum upload
  dump production pertama. Penyiapan kunci pemulihan/tujuan notifikasi adalah
  bagian penerimaan, bukan asumsi tersedia.

Aktivasi VM adalah tahap operasional setelah paket/diff/hasil tes direview.
Uji restore pertama dari backup nyata dilakukan pada target uji yang disetujui,
tanpa mount volume production, tanpa port publik dan tanpa memulai API/provider.
Uji itu menyalin data sehingga scope penanganannya harus jelas; jangan membaca
atau menampilkan isi record pelanggan dalam laporan. Catat bukti keberhasilan
restore dan waktu pemulihan; jadwalkan pengulangan berkala, usulan bulanan,
dengan pemegang kunci/lingkungan yang berwenang.

Sebelum transfer/impor nyata membesar, nilai ulang RPO/RTO, durasi dump/restore
dan kebutuhan strategi pemulihan lebih rapat. Rancangan per jam ini tidak
otomatis memenuhi kebutuhan sistem transaksi di masa depan.

## Sumber

- Snapshot inventaris VM 13 Desember 2026: dump production terbaru yang
  diperlihatkan berumur sekitar 70 jam; lokasi dump dan database ada pada
  filesystem yang sama; restore/off-VM belum terbukti pada saat itu.
- [Helper production](../../deploy/release/deploy-stack.sh): pg_dump custom sebelum
  migration, file .partial, pg_restore --list, rename dan mode 600.
- [Uploader gambar](../../apps/api/src/articles/article-object-storage.ts): ACL
  public-read; jalur ini tidak digunakan untuk backup database.
- [PostgreSQL 17 SQL dump](https://www.postgresql.org/docs/17/backup-dump.html)
  dan [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html): dump
  konsisten dan pemulihan archive. Dump online tetap dapat berinteraksi dengan
  lock DDL; jangan menjanjikan dampak nol untuk seluruh workload.
- [Spaces file permissions](https://docs.digitalocean.com/products/spaces/how-to/set-file-permissions/):
  objek publik/privat berbeda; kondisi bucket aktual tetap perlu diverifikasi.
